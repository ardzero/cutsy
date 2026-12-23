// Adapted from Glassrune, Copyright (C) 2026 ardzero. GPL v3. See NOTICE.
// Native window effects Electrobun 2.0.7 doesn't expose (vibrancy, content
// min size, shadow on transparent windows). The macOS ones are backed by
// native/macos/window_effects.m, compiled by scripts/build-native.ts and copied
// into the bundle at app/native/libcutsy.dylib. The Windows ones call system
// DLLs directly.

import { dlopen, FFIType, type Pointer } from "bun:ffi";
import { existsSync } from "node:fs";
import { release } from "node:os";
import { resolve } from "node:path";
import { PATHS, type BrowserWindow } from "electrobun/main";

// AppKit enum values (NSVisualEffectView.h).
const VisualEffectMaterial = { HudWindow: 13 } as const;
const VisualEffectState = {
	FollowsWindowActiveState: 0,
	Active: 1,
	Inactive: 2,
} as const;

const symbols = {
	cutsy_apply_vibrancy: {
		args: [FFIType.ptr, FFIType.i64, FFIType.i64],
		returns: FFIType.bool,
	},
	cutsy_set_content_min_size: {
		args: [FFIType.ptr, FFIType.f64, FFIType.f64],
		returns: FFIType.void,
	},
	cutsy_set_has_shadow: {
		args: [FFIType.ptr, FFIType.bool],
		returns: FFIType.void,
	},
} as const;

type Lib = ReturnType<typeof dlopen<typeof symbols>>["symbols"];
let lib: Lib | null | undefined;

const load = (): Lib | null => {
	if (lib !== undefined) return lib;
	if (process.platform !== "darwin") {
		lib = null;
		return lib;
	}
	const path = resolve(PATHS.RESOURCES_FOLDER, "app/native/libcutsy.dylib");
	if (!existsSync(path)) {
		console.warn(`window-effects: ${path} not found; native effects disabled`);
		lib = null;
		return lib;
	}
	lib = dlopen(path, symbols).symbols;
	return lib;
};

const withPtr = (win: BrowserWindow, run: (lib: Lib, ptr: Pointer) => void) => {
	const native = load();
	const ptr = win.ptr;
	if (!native || !ptr) return;
	run(native, ptr);
};

/** Writer's `minWidth` / `minHeight` (content size, in points). */
export const setContentMinSize = (win: BrowserWindow, width: number, height: number) =>
	withPtr(win, (native, ptr) => native.cutsy_set_content_min_size(ptr, width, height));

/** Electrobun disables the shadow on transparent windows; Tauri keeps it. */
export const setHasShadow = (win: BrowserWindow, hasShadow: boolean) =>
	withPtr(win, (native, ptr) => native.cutsy_set_has_shadow(ptr, hasShadow));

// Windows 11 22H2 added system backdrops (DWMWA_SYSTEMBACKDROP_TYPE).
const ACRYLIC_BUILD = 22621;
const DWMWA_SYSTEMBACKDROP_TYPE = 38;
const DWMSBT = { None: 1, Acrylic: 3 } as const;
const WM_NCACTIVATE = 0x0086;

const wide = (text: string) => Buffer.from(`${text}\0`, "utf16le");

/** True on Windows builds that can draw an Acrylic backdrop behind the window. */
export const canUseAcrylic = () =>
	process.platform === "win32" && Number(release().split(".")[2]) >= ACRYLIC_BUILD;

/** Makes WebView2 paint a transparent page background. Must run before the first webview is created. */
export const allowTransparentWebView = () => {
	const kernel = dlopen("kernel32.dll", {
		SetEnvironmentVariableW: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.i32 },
	});
	// WebView2 reads this when it creates a webview; alpha 0 is the only see-through value it allows.
	kernel.symbols.SetEnvironmentVariableW(
		wide("WEBVIEW2_DEFAULT_BACKGROUND_COLOR"),
		wide("0"),
	);
	kernel.close();
};

const loadDwm = () =>
	dlopen("dwmapi.dll", {
		DwmExtendFrameIntoClientArea: {
			args: [FFIType.ptr, FFIType.ptr],
			returns: FFIType.i32,
		},
		DwmSetWindowAttribute: {
			args: [FFIType.ptr, FFIType.u32, FFIType.ptr, FFIType.u32],
			returns: FFIType.i32,
		},
	}).symbols;
const loadUser32 = () =>
	dlopen("user32.dll", {
		IsIconic: { args: [FFIType.ptr], returns: FFIType.i32 },
		PostMessageW: {
			args: [FFIType.ptr, FFIType.u32, FFIType.u64, FFIType.i64],
			returns: FFIType.i32,
		},
	}).symbols;

/** `off` stops the native blur, `focused` drops it in the background and `always` keeps it. */
export type Backdrop = "off" | "focused" | "always";

const macBackdrop = (win: BrowserWindow) => (mode: Backdrop) =>
	withPtr(win, (native, ptr) => {
		const state = {
			off: VisualEffectState.Inactive,
			focused: VisualEffectState.FollowsWindowActiveState,
			always: VisualEffectState.Active,
		}[mode];
		if (!native.cutsy_apply_vibrancy(ptr, VisualEffectMaterial.HudWindow, state))
			console.warn("window-effects: vibrancy not applied (no content view)");
	});

const windowsBackdrop = (win: BrowserWindow) => {
	const dwm = loadDwm();
	const user32 = loadUser32();
	let current: Backdrop = "off";
	// Windows swaps Acrylic for a solid color once the frame turns inactive. Marking the frame
	// active again on blur keeps the system blur, with no timer or redraw of our own. Minimizing
	// also blurs, and doing this then would leave the restored window drawn as inactive.
	win.on("blur", () => {
		if (current === "always" && win.ptr && !user32.IsIconic(win.ptr))
			user32.PostMessageW(win.ptr, WM_NCACTIVATE, 1, 0);
	});
	// Margins of -1 extend the frame over the whole window so the backdrop shows through the page.
	if (win.ptr)
		dwm.DwmExtendFrameIntoClientArea(win.ptr, new Int32Array([-1, -1, -1, -1]));
	return (mode: Backdrop) => {
		current = mode;
		if (!win.ptr) return;
		const type = mode === "off" ? DWMSBT.None : DWMSBT.Acrylic;
		const failed = dwm.DwmSetWindowAttribute(
			win.ptr,
			DWMWA_SYSTEMBACKDROP_TYPE,
			new Int32Array([type]),
			4,
		);
		if (failed) console.warn(`window-effects: Acrylic not applied (HRESULT ${failed})`);
	};
};

/** Returns a setter for the blur behind `win`: vibrancy on macOS, Acrylic on Windows 11. */
export const createBackdrop = (win: BrowserWindow): ((mode: Backdrop) => void) => {
	if (process.platform === "darwin") return macBackdrop(win);
	return canUseAcrylic() ? windowsBackdrop(win) : () => {};
};

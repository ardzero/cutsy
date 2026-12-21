// Adapted from Glassrune, Copyright (C) 2026 ardzero. GPL v3. See NOTICE.
// Native window effects Electrobun 2.0.7 doesn't expose (vibrancy, content
// min size, shadow on transparent windows). Backed by native/macos/
// window_effects.m, compiled by scripts/build-native.ts and copied into the
// bundle at app/native/libcutsy.dylib.

import { dlopen, FFIType, type Pointer } from "bun:ffi";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { PATHS, type BrowserWindow } from "electrobun/main";

// AppKit enum values (NSVisualEffectView.h).
export const VisualEffectMaterial = { HudWindow: 13 } as const;
export const VisualEffectState = {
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

/** Writer's `windowEffects: { effects: ["hudWindow"], state:
 *  "followsWindowActiveState" }`. */
export const applyVibrancy = (
	win: BrowserWindow,
	material: number = VisualEffectMaterial.HudWindow,
	state: number = VisualEffectState.FollowsWindowActiveState,
) => {
	withPtr(win, (native, ptr) => {
		if (!native.cutsy_apply_vibrancy(ptr, material, state)) {
			console.warn("window-effects: vibrancy not applied (no content view)");
		}
	});
};

/** Writer's `minWidth` / `minHeight` (content size, in points). */
export const setContentMinSize = (win: BrowserWindow, width: number, height: number) =>
	withPtr(win, (native, ptr) => native.cutsy_set_content_min_size(ptr, width, height));

/** Electrobun disables the shadow on transparent windows; Tauri keeps it. */
export const setHasShadow = (win: BrowserWindow, hasShadow: boolean) =>
	withPtr(win, (native, ptr) => native.cutsy_set_has_shadow(ptr, hasShadow));

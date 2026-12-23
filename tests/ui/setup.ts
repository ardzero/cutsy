import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";
Object.assign(globalThis, { __UI_SDK_STRICT__: true });
HTMLElement.prototype.showPopover = function () {};
HTMLElement.prototype.hidePopover = function () {};
Element.prototype.getAnimations = () => [];
Element.prototype.scrollIntoView = function () {};
Element.prototype.checkVisibility = () => true;
Element.prototype.getClientRects = () => [] as unknown as DOMRectList;
document.elementFromPoint = () => null;
document.elementsFromPoint = () => [];
globalThis.ResizeObserver = class {
	observe() {}
	unobserve() {}
	disconnect() {}
};
Object.defineProperty(window, "matchMedia", {
	value: vi.fn(() => ({
		matches: true,
		addEventListener() {},
		removeEventListener() {},
	})),
});
document.head.append(
	Object.assign(document.createElement("style"), {
		textContent: "[popover] {display:block!important}",
	}),
);
afterEach(cleanup);

globalThis.IntersectionObserver = class {
	root = null;
	rootMargin = "0px";
	thresholds = [0];
	observe() {}
	unobserve() {}
	disconnect() {}
	takeRecords() {
		return [];
	}
} as unknown as typeof IntersectionObserver;

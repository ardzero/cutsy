// Adapted from Glassrune, Copyright (C) 2026 ardzero. GPL v3. See NOTICE.
// Native window effects Electrobun doesn't expose yet, loaded from Bun via
// bun:ffi with BrowserWindow#ptr (an NSWindow *).
//
// Mirrors what Writer gets from Tauri on macOS:
//   - windowEffects { effects: [hudWindow], state: followsWindowActiveState }
//     (tauri's window-vibrancy: an NSVisualEffectView behind the webview)
//   - minWidth / minHeight            (NSWindow.contentMinSize)
//   - the default window shadow       (Electrobun turns it off for
//                                      transparent windows)

#import <Cocoa/Cocoa.h>

static void onMain(dispatch_block_t block) {
  if ([NSThread isMainThread]) {
    block();
  } else {
    dispatch_sync(dispatch_get_main_queue(), block);
  }
}

static NSString *const kEffectViewId = @"com.ardzero.cutsy.vibrancy";

/// Insert (or update) an NSVisualEffectView at the bottom of the content
/// view. `material` is an NSVisualEffectMaterial, `state` an
/// NSVisualEffectState. Returns false when the window has no content view.
bool cutsy_apply_vibrancy(void *windowPtr, int64_t material, int64_t state) {
  __block bool ok = false;
  onMain(^{
    NSWindow *window = (__bridge NSWindow *)windowPtr;
    NSView *content = window.contentView;
    if (!content) return;

    NSVisualEffectView *effect = nil;
    for (NSView *subview in content.subviews) {
      if ([subview.identifier isEqualToString:kEffectViewId]) {
        effect = (NSVisualEffectView *)subview;
        break;
      }
    }
    if (!effect) {
      effect = [[NSVisualEffectView alloc] initWithFrame:content.bounds];
      effect.identifier = kEffectViewId;
      effect.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
      [content addSubview:effect positioned:NSWindowBelow relativeTo:nil];
    }
    effect.material = (NSVisualEffectMaterial)material;
    effect.blendingMode = NSVisualEffectBlendingModeBehindWindow;
    effect.state = (NSVisualEffectState)state;
    ok = true;
  });
  return ok;
}

void cutsy_set_content_min_size(void *windowPtr, double width, double height) {
  onMain(^{
    NSWindow *window = (__bridge NSWindow *)windowPtr;
    window.contentMinSize = NSMakeSize(width, height);
  });
}

void cutsy_set_has_shadow(void *windowPtr, bool hasShadow) {
  onMain(^{
    NSWindow *window = (__bridge NSWindow *)windowPtr;
    window.hasShadow = hasShadow;
    [window invalidateShadow];
  });
}


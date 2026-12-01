# Clip-path audit, partial checkpoint

Incomplete. Only the entries below have verdicts. Acceptance target: 156 entries
(159 def lines across six files, minus three live functions). No claim of full parity.
Next: brain.py _provider_trouble, then require_ai and the remaining brain helpers,
followed by transcribe.py, fetch_model.py, tools.py, media.py and render.py.
Known unresolved brain gaps: provider trouble alerts, pre-start AI probe wiring,
and exact formatting/rounding at decimal ties. These require further comparison.

- brain._rules: ported, brain.ts rules; called from findClips and describeClip prompt assembly.
- brain._focus: ported, brain/text.ts focusNote; called from findClips.
- brain._safe: ported, brain/text.ts safeText; called from prompt builders; fixture.
- brain._text: ported, brain/text.ts postText; called from tidy and hookText; fixture.
- brain.hook_text: ported, brain/text.ts hookText; called from tidy, listen and translation; fixture.
- brain._num: ported, brain/signals.ts number; called from findClips, snapTimes and listen.
- brain._tidy: ported, brain/text.ts tidy; called from findClips and describeClip; fixture.
- brain._same_word: ported, brain/text.ts sameWord; called from cleanCaptions; fixture.
- brain._overlaps: replaced by findClips inline overlap rejection; called while ranking candidates; fixture in brain-flow.
- brain.make_lines: ported, brain/signals.ts makeLines; called from findClips, listen and translation; fixture.
- brain.make_lines.flush: ported, brain/signals.ts makeLines.flush; called at line boundaries and end of input; fixture.
- brain.loud_zscore: ported, brain/signals.ts loudZscore; called from findClips; fixture.
- brain.retry_wait: replaced by ai/retry.ts retryDelay with abortableDelay; called from AIClient.generate; remaining retry-policy comparison pending.
- brain._items: replaced by findClips inline object filtering; called for each AI window response; fixture.
- brain._first: replaced by brain/description.ts firstItem; called from describeClip; fixture.
- brain._one_prompt: replaced by describeClip inline prompt assembly; called for manual and refreshed descriptions; fixture.
- brain.describe: ported, brain/description.ts describeClip manual mode; called from clip description RPC; fixture plus empty-object retry regression.
- brain.post_text: replaced by describeClip refresh mode; called from clip description RPC; sparse speech and unusable answers tested.

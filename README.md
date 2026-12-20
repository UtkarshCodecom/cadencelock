# CadenceLock

A typing-rhythm lock in vanilla HTML, CSS and JavaScript. It checks what you type and the timing between your keys.

**Live:** https://utkarshcodecom.github.io/cadencelock/

![CadenceLock](screenshot.png)

## How to use
1. Choose a passphrase and type it 3 times, pressing Enter after each.
2. Type it again to unlock.
3. Move the tolerance slider, or switch between strict and relative scoring.

## How the score works
Each saved gap is the average of your 3 repetitions. For every gap, `closeness()` gives `1 - |typed - saved| / saved`, never below 0. `score()` is the average of these as a percentage. You unlock if the text is exact and the score is at least `100 - tolerance`. Relative mode first scales your attempt to the same total time as the profile.

## README questions

**1. Backspace twice, then Shift for a capital: how do timestamps stay in sync?**
`onKeyDown` only stores the time of a character key (`event.key.length === 1`), so Shift and Backspace are never timed. `onInput` runs after the text changes: one new character at the end pushes one timestamp, and a shorter value cuts `times` to the same length (`times.length = value.length`). Two Backspaces remove two timestamps. Any other change, such as editing in the middle, clears the attempt. A pause spent correcting stays in that gap, so it can lower the score.

**2. Saved gap 200 ms, typed 300 ms: what score?**
In strict mode `closeness(200, 300)` is `1 - 100/200 = 0.5`, so that gap scores 50%. The final score is the average over all gaps. The tolerance slider does not change the score. It changes the pass mark (`passMark()` is `100 - tolerance`) and which bars turn red. At 30% tolerance you need 70%; at 50% you need 50%.

## AI use
The code and this README were written with Claude (an AI assistant).

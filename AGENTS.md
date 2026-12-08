# GradeTrack contributor instructions

Read this guide before changing any part of GradeTrack. Use the current request to define the scope, then inspect the relevant source and tests. GradeTrack helps university students understand their grades across subjects. A student should be able to enter a score, see what it means, and find out what they need on the final without doing the math themselves.

## Working in this repository

GradeTrack is a static application written in HTML, CSS, and plain JavaScript. Edit the source in `dist/`. Open `dist/index.html` locally or serve `dist/` with a static HTTP server. The checked-in app runs directly without a package install or build step.

| Where to work | Responsibility |
| --- | --- |
| `dist/index.html` | Entry point, script loading order, welcome screen, Help controls, and dialogs. |
| `dist/app.js` | Subject selection, Scores, grading settings, comparison, What-if, final exam targets, guided tutorial, and reveal interactions. |
| `dist/subjects.js` | Independent subject state, category and assessment defaults, grading presets per subject, and the Calculus 1 sample. |
| `dist/grading.js` | Input parsing, percentage and weight validation, threshold comparisons, and grade equivalency bands. |
| `dist/calculator.js` | Assessment grades, weighted category and course results, simulations, and the final exam predictor. Reuse `assess`, `evaluate`, and `predict` in their respective roles. |
| `dist/styles.css` and `dist/fonts/` | Maroon palette, typography, responsive layouts, focus states, and motion preferences. |
| `dist/reveal-audio.js` and `dist/reveal-yay.mp3` | Countdown and result sounds, passing cheer, and celebration playback. |
| `tests/calculator.test.cjs` | Node's built-in test runner exercises the same calculation scripts used in the browser. Run `node --test` from the repository root. |

## Student data and subject settings

- Keep the calculator usable immediately without an account. The welcome screen offers direct access to Scores and an optional tutorial. Help lets students revisit the tutorial or load the sample.
- Scores, settings, simulations, and estimates live in page memory and clear on refresh or close. Get explicit approval before introducing persistence, cloud sync, a database, or personal data collection. Avoid unnecessary tracking, analytics, and cookies.
- Only the appearance choice (light or dark) may be saved in localStorage under `gradetrack-theme`. Academic records and feedback drafts stay in page memory.
- Keep assessments, categories, weights, grading base, passing target, equivalency edits, and projections independent for each subject. Calculus 1 is a sample. New subjects start with Base 15, a 75% passing target, 35% exams, 35% final exam, 10% quizzes/assignments/plates, and 20% boardwork/seatwork/oral recitation. Use the active subject's settings in every calculation.
- On Scores, show actual assessments with final categories last. Place the adaptive target or reveal after the categories and coursework estimates. Use Plan ahead for trial scores and predictor controls.
- Update routine assessment results and final exam targets when inputs are sufficient. Identify the missing score, total, category assumption, or invalid setting when a result cannot be calculated.
- **Help → Send Feedback** submits to Formspree through `dist/feedback.js`. Keep submissions anonymous by default, with an optional reply email. Send only the feedback fields and spam check. Keep grades and other worksheet data out of automatic submissions. Preserve the privacy notice about technical request data, accessible submission states, and manual retry with the draft intact.

## Grading rules

1. Apply the base once: `adjusted = base + (100 − base) × (earned / total)`. At Base 15, 20/30 gives 71.67% for display. Require finite inputs, positive assessment totals, and earned points from zero through the permitted total. A blank score is unrecorded. A recorded zero is a score. Only an explicit planning assumption may substitute zero for a blank score with a known total.
2. Respect the category's aggregation mode. Equally weighted assessments each have one vote in the average. Points-weighted assessments use their possible points as weights. A complete course grade is `Σ(category grade × category weight / 100)` with weights totaling 100% and all positive-weight categories accounted for. Direct contributions are already weighted points. Whole-category estimates are already adjusted grades. Apply neither a second base adjustment nor a second category weight.
3. Calculate with full precision. Round for display. Use the shared threshold and band comparisons to handle floating-point boundaries. With a 75% threshold, 74.99% is below passing, while 75.00% and 75.01% pass. A value that only rounds up to 75.00% for display is still below the threshold.
4. Preserve the provisional University of Mindanao preset (4.0 highest) as the default and the optional 1.00–5.00 preset (1.00 highest). Keep bands editable per subject. Classify against the selected band's minimum before display rounding. The subject's passing threshold determines pass status independently of its equivalency description.
5. Keep trial scores separate from recorded scores until the student explicitly applies them. What-if and the predictor share assumptions. Distinguish pending, reachable, secured, and impossible final exam targets. For uniformly weighted questions, report the minimum whole number of correct answers that reaches the target.

### Required regression for grading changes

Run the existing suite and preserve its Calculus 1 fixture. Use Base 15, a 75% passing target, seven equally weighted exams, and the sample's **combined participation** option. Record exams 1–6 as **20/30, 22/30, 18/30, 29/50, 11/25, 17/25**. Leave exam 7 blank in the records and simulate **30/30** for it.

| Component | Expected result | Contribution to course grade |
| --- | --- | --- |
| Exams, 35% | Seven-exam adjusted average ≈ 72.0714% | 25.225 percentage points |
| Final exam, 35% | Simulated 17/20 gives 87.25% adjusted | 30.5375 percentage points |
| Participation, 30% | 20 of 30 direct weighted points | 20 percentage points |
| Projected course grade | **75.7625%** | Display **75.76%**, projected pass |

Cover missing and invalid scores, recorded zeros, different bases, unequal exam totals, custom weights, exact thresholds, and rounding boundaries. Exercise impossible targets, minimum correct answers, and recorded versus projected results. Confirm that a simulation leaves its recorded inputs intact.

## Signature reveal

- When all required scores or eligible coursework estimates are available, offer the reveal button on Scores and open the dialog when the student activates it. Keep the overall result behind **Reveal final grade**, including when switching to Plan ahead or Compare subjects. Label a fully recorded result as a final grade and an estimate or simulation as projected.
- On activation, show **3 → 2 → 1** over approximately three seconds, then reveal automatically. Keep focus inside the dialog. During the countdown, suppress Escape and backdrop dismissal, hide Skip and Close actions, and block bypass via in-app navigation. Scope this behavior to the app and leave browser and operating-system controls available.
- Guard against duplicate timers and repeated activation. Respect reduced motion while keeping the countdown duration. If the animation or timer fails, show the result and provide a working exit.
- Show the percentage, pass status, active threshold, margin above or below it, and enabled grade equivalency. Restore dismissal and focus, with **View grade breakdown** and **Back to scores** available. Reopening the same revealed result should go straight to it.
- Sound defaults to **on** and students can mute it in Help. Preserve countdown ticks, the one-time passing cheer followed by a looping melody, and the subdued below-passing cue. Stop celebration audio on breakdown, exit, or page hide. A blocked audio device or unavailable clip must still allow the result to appear.

## Interface and accessibility

Preserve the maroon identity, Source Sans 3 body text, and Barlow Condensed headings. Use clear hierarchy, consistent spacing, visible interaction states, and labels students recognize. Show pass status in words as well as color. Prefer semantic controls with accessible labels, associated errors, announced results, visible keyboard focus, usable touch targets, and adequate contrast. Check long category names, grade labels, and dialogs on small screens for overlap or horizontal scrolling.

Use the centralized light and dark theme tokens in `dist/styles.css` for new components. Keep the icon-only theme button beside Help. Check contrast, focus, and responsive layouts in both themes.

Keep the optional, restartable walkthrough in academic order: welcome, subject setup, actual scores, upcoming final, adaptive result, then Plan ahead. Match examples to the active worksheet or label them illustrative. Preserve student data, reveal authorization, and starting context. Make normal helper text useful independently and verify spotlight placement and keyboard exits in both themes.

For a major redesign, inspect the existing workflow and identify specific usability problems. Present three distinct directions covering typography, colors, layout, and mood. Recommend one and get the owner's approval before implementing it. Check responsiveness and accessibility afterward. For small refinements, proceed within the requested scope. Use decorative effects, icons, gradients, shadows, and animation only when they serve the student's task or the established reveal experience.

## Engineering, verification, and release

- Keep changes focused. Follow existing formatting, use readable names, and keep business rules in the grading and calculation modules. Reuse existing functions where appropriate. Explain the benefits, drawbacks, migration cost, and risks of a substantial architecture or framework change and obtain approval first. Get approval before destructive work or removal of working functionality.
- Validate inputs and handle errors gracefully. Use text content for user-entered values or escape them before HTML interpolation. Review dependencies, external links, and the privacy implications of external services. Keep credentials, private keys, and secret tokens out of the client and Git history.
- For behavior changes, run relevant existing tests, exercise the affected workflow and nearby features, check for JavaScript errors, and verify affected calculations. Use the existing test infrastructure unless a new tool has a clear justification. For UI changes, check keyboard use, dialog focus, and responsive layouts. Cover desktop and mobile sizes for major changes.
- GitHub hosts the source. The README identifies [the public Vercel site](https://mygradetrack.vercel.app). The checked-in `.openai/hosting.json` declares `dist` for **Sites** hosting. Confirm Vercel's actual project, build, and output settings before deployment work. Review the diff for secrets, run applicable checks, and verify affected behavior after an authorized release. Get explicit authorization before deploying, removing domains, deleting projects, or changing live infrastructure.
- End substantive coding tasks with a short report covering what changed and why, affected files, commands and checks actually run, behavior verified, remaining issues or untested areas, and any necessary follow-up. If browser checks were unavailable, say so.

## Ideas awaiting a separate request

Tester feedback points to fewer clicks, clearer exam inputs and instructions, and more visible final exam targets. Investigate the actual workflow before changing it. Other proposals include PWA installation and offline caching for hosted visits, Google Play distribution, more university presets, advanced analytics, and expanded accessibility features. The bundled calculator already supports local offline use. Implement a proposal only when requested.

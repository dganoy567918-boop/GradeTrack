# GradeTrack

GradeTrack is a multi-subject university grade calculator. It runs entirely in the browser using HTML, CSS, and vanilla JavaScript.

## Run locally

Open [dist/index.html](dist/index.html) in a browser, or serve the `dist` folder with VS Code Live Server. The calculator includes its fonts and works offline. It begins with an editable, blank subject. **Load Sample Calculus 1 Scenario** creates a separate subject with six example exams.

Use **Grading settings** to set the base, passing threshold, assessment types, weights, and aggregation. The starter weights are 35% exams, 35% final, and 30% coursework. **Compare subjects** shows recorded grade, exam average, progress, and passing target side by side.

## How grades are calculated

- Each point score uses `Base + (100 − Base) × Earned / Possible`. Equal-weight categories average the adjusted scores. Points-weighted categories weight each adjusted score by its possible points.
- The recorded grade is the weighted average over the portion of the course assessed so far. Weighted contributions use each assessment’s share of the full category. For points-weighted categories, all possible points must be known to calculate that share. Empty scores do not earn zero by default.
- An overall course grade requires category weights totaling 100% and every assessment in each positive-weight category. The exam progress summary covers categories marked **Exams**. The final has its own category type.
- The sample’s combined participation option replaces both participation categories with one direct contribution of up to 30 percentage points. Switch back to recover their independent entries.
- **What-if** and **Final exam target** share expected assessment scores. Forecasts use recorded values for blank entries, with an explicit option to give missing earned scores zero when totals are known. The final exam target shows the score needed with the other inputs held fixed. If uniformly weighted questions are specified, the calculator rounds up to a whole answer and projects the grade at that attainable score.
- The optional UM grade conversion is a provisional, editable reference. A grade enters a band at its exact minimum. Display rounding does not determine passing status or grade equivalency.

Subjects, scores, settings, and simulations live in temporary memory. Refreshing or closing the page clears them. The application does not send scores to a server or store them on the device.

## Verify the calculation engine

Run `node --test` from the project folder. The tests load the same calculation scripts used by the app. Node.js is only used for testing.

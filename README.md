# GradeTrack

GradeTrack is a browser-based university grade calculator. It helps students record assessment scores, understand their current standing, and plan the score they need on a final exam.

**Developed by Derick Jay Ganoy**

Live app: [gradetrack.awakebramble2.chatgpt.site](https://gradetrack.awakebramble2.chatgpt.site)

## What it does

- Record scores for exams, final exams, and coursework.
- Calculate adjusted grades using the subject's grading settings and category weights.
- Show whether an assessment is passing based on the selected threshold.
- Compare subjects and test possible scores with What-if planning.
- Calculate the final exam score needed to reach a target grade.
- Work offline in the browser without sending scores to a server.

## Run locally

Open [dist/index.html](dist/index.html) in a browser, or serve the `dist` folder with VS Code Live Server. The calculator includes its fonts and works offline.

In **Scores**, enter the score and total points for each assessment. For an exam score of 18 out of 25, enter **18** in **Exam score** and **25** in **Total exam points**. **Help** opens the guided tutorial and a sample subject with six example exams.

The starter weights are 35% **Exams**, 35% **Final Exam**, 10% **Quizzes, Assignments, Plates**, and 20% **Boardwork, Seatwork, Oral Recitation**. Open **Subject options** → **Grading settings** to rename, remove, or reweight categories to match your syllabus. The weights must add up to 100%.

Open **Plan ahead** to try different scores or find the score you need on the final. **Compare subjects** is under **Subject options**.

## How grades are calculated

- Each score uses `Base + (100 - Base) x Score / Total points`. Equal-weight categories average the adjusted scores. Points-weighted categories weight each adjusted score by its total points.
- The recorded grade is the weighted average over the portion of the course assessed so far. Weighted contributions use each assessment's share of the full category. For points-weighted categories, all possible points must be known to calculate that share. Empty scores do not earn zero by default.
- An overall course grade requires category weights totaling 100% and every assessment in each positive-weight category. The exam progress summary covers categories marked **Exams**. The final has its own category type.
- The sample's combined participation option replaces both participation categories with one direct contribution of up to 30 percentage points. Switch back to recover their independent entries.
- **What-if** and **Final exam target** share expected assessment scores. Forecasts use recorded values for blank entries, with an explicit option to give missing earned scores zero when totals are known. The final exam target shows the score needed with the other inputs held fixed.
- New subjects use the provisional University of Mindanao grade scale by default, with 4.0 as the highest point grade. In **Grading settings → Grade equivalency**, select the optional **1.00–5.00 scale** with 1.00 as the highest, edit the bands for the subject, or turn off letter and point grades. The subject’s passing threshold is set separately.

Subjects, scores, settings, and simulations live in temporary memory. Refreshing or closing the page clears them. The application does not send scores to a server or store them on the device.

## Verify the calculation engine

Run `node --test` from the project folder. The tests load the same calculation scripts used by the app. Node.js is only used for testing.

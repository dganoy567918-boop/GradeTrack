# GradeTrack

GradeTrack is a browser-based university grade calculator. It helps students record assessment scores, understand their current standing, and plan the score they need on a final exam.

**Developed by Derick Jay Ganoy**

Live app: [mygradetrack.vercel.app](https://mygradetrack.vercel.app)

## Application Preview

### Scores

![GradeTrack scores and exam calculation](docs/screenshots/01-scores.png)

### Final Exam Target

![Final exam score needed to pass](docs/screenshots/02-final-exam-target.png)

### Plan Ahead

![Final exam target shown in points](docs/screenshots/03-plan-ahead.png)

### Try Different Scores

![GradeTrack score simulation](docs/screenshots/04-score-simulation.png)

### Projected Grade Reveal

![GradeTrack projected final grade reveal](docs/screenshots/05-projected-grade.png)

## What it does

- Record scores for exams, final exams, and coursework.
- Calculate adjusted grades using the subject's grading settings and category weights.
- Show whether an assessment is passing based on the selected threshold.
- Compare subjects and test possible scores with What-if planning.
- Calculate the final exam score needed to reach a target grade.
- Work offline in the browser without sending scores to a server.

## Run locally

Open [dist/index.html](dist/index.html) in a browser, or serve the `dist` folder with VS Code Live Server. The calculator includes its fonts and works offline.

GradeTrack follows your device’s light or dark appearance. Use the moon or sun beside **Help** to switch in one click. The browser remembers only that appearance choice on this device when local storage is available.

In **Scores**, enter the score and total points for each assessment. For an exam score of 18 out of 25, enter **18** in **Exam score** and **25** in **Total exam points**. Start the optional six-step tutorial from the welcome screen or **Help → Guided tutorial**. It explains your current subject, actual scores, upcoming final, the target or reveal card, and Plan ahead. Skip, finish, or press Escape to return to your work. **Help → Load sample** opens the Calculus example separately.

The starter weights are 35% **Exams**, 10% **Quizzes, Assignments, Plates**, 20% **Boardwork, Seatwork, Oral Recitation**, and 35% **Final Exam**. Open **Subject options** → **Grading settings** to rename, remove, or reweight categories to match your syllabus. The weights must add up to 100%.

Open **Plan ahead** to try different scores or find the score you need on the final. **Compare subjects** is under **Subject options**.

Enter actual results on **Scores** and leave an upcoming final blank. Below the categories, **View final exam target** shows the required raw score immediately. When the final total is unknown, GradeTrack shows the required percentage if the assessment’s weight can be determined. **Review assumptions** opens **Plan ahead** for hypothetical scores, a custom final total, and question weights. A target can use a labeled whole-category estimate from Scores. Entering an individual trial for that category uses its assessment rows instead.

Exam categories show their recorded average beside the entries. Longer categories include an add-assessment shortcut above their rows. **Subject options** also offers Rename and Remove, with confirmation before deleting a subject.

Once the required scores or coursework estimates are complete, choose **Reveal final grade** on Scores to start the three-second countdown. Editing a score updates the worksheet immediately. Completed simulations and expected-final scenarios use **Reveal projected grade** and the three-second countdown. An exact match to a revealed recorded result in the same subject opens immediately. Changing a value used for the result requires a fresh reveal. Trial scores stay separate from records until **Apply to recorded scores** is confirmed.

## How grades are calculated

- Each score uses `Base + (100 - Base) x Score / Total points`. Equal-weight categories average the adjusted scores. Points-weighted categories weight each adjusted score by its total points.
- The recorded grade is the weighted average over the portion of the course assessed so far. Weighted contributions use each assessment's share of the full category. For points-weighted categories, all possible points must be known to calculate that share. Empty scores do not earn zero by default.
- An overall course grade requires category weights totaling 100% and every assessment in each positive-weight category. The exam progress summary covers categories marked **Exams**. The final has its own category type.
- The sample's combined participation option replaces both participation categories with one direct contribution of up to 30 percentage points. Switch back to recover their independent entries.
- **What-if** and **Final exam target** share expected assessment scores. Forecasts use recorded values for blank entries, with an explicit option to give missing earned scores zero when totals are known. The final exam target shows the score needed with the other inputs held fixed.
- New subjects use the provisional University of Mindanao grade scale by default, with 4.0 as the highest point grade. In **Grading settings → Grade equivalency**, select the optional **1.00–5.00 scale** with 1.00 as the highest, edit the bands for the subject, or turn off letter and point grades. The subject’s passing threshold is set separately.

Subjects, scores, settings, and simulations live in temporary memory. Refreshing or closing the page clears them. The application does not send scores to a server or store them on the device.

## Feedback

Open **Help → Send Feedback**, choose a category, and enter a message of up to 2,000 characters. A feature and reply email are optional. Feedback needs an internet connection. If submission fails, the draft stays available in the same tab for a manual retry.

The form action in `dist/index.html` points to `https://formspree.io/f/xbgowabv`, the public endpoint for **GradeTrack Feedback**. The submission code in `dist/feedback.js` sends the chosen fields and Formspree’s hidden `_gotcha` spam check. GradeTrack never automatically attaches worksheet data. Formspree may receive technical request information. Leave grades, student IDs, and other sensitive information out of the message.

To verify receipt, sign in to Formspree, open **GradeTrack Feedback → Submissions**, and find the message by its text and submission time. Check the spam folder if needed. The in-app confirmation means Formspree accepted the request. To verify email notifications separately, check the form’s notification recipient and the recipient’s inbox or spam folder. GradeTrack needs no API key or backend setup.

## Verify the calculation engine

Run `node --test` from the project folder. The tests load the same calculation scripts used by the app. Node.js is only used for testing. With Playwright and Chromium available, run `node tests/browser-workflows.cjs` for workflow and theme checks at 320, 390, 768, and 1280px. Set `BROWSER_CHANNEL=msedge` to use installed Microsoft Edge.

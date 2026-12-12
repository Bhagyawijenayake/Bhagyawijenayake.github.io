# Pocket Ledger: your money manager app

This is a phone app that runs from a web link (a "PWA"). It can read your old **Money Manager** `.mmbak` backups.
Once you add it to your phone's home screen, it opens full screen and works without internet.
Your data stays **only on your phone**.

## Screens
- **Home**: a big **safe to spend today** number, Income · Spent · Saved, a one-line budgets summary,
  and the 🐷 saving card (savings-goal ring, 🔥 logging streak, 🟢 under-budget day dots, 🙅 "I skipped it" jar).
  Below that, the month's transactions as a list or calendar, with search and filters.
- **＋ button**: add an expense, income or transfer. Everything fits on one screen: amount keypad (it can do sums like `250+50`),
  swipeable categories, Need/Want, account, date and note. Paste a bank SMS to fill it in automatically.
  Transfer fees fill themselves in from your last transfer between the same accounts. Close it with ✕ or the phone's Back button.
- **Stats**: your money plan (Needs / Wants / Saved as a share of income, with a savings goal), a donut chart by category,
  Needs vs Wants, and a 6-month trend. "Tag" lets you quickly mark untagged spending as Need or Want.
- **Accounts**: net worth, grouped balances, savings accounts and people you lend to, each account's history, and "Adjust balance".
- **More**: sync with Money Manager, Google Drive and file backups, categories (emoji, budgets, Need/Want),
  🧹 tidy up categories, daily reminders, look (light/dark/auto) and size (compact/bigger), and check for update.

## Keeping both apps in sync (More → Sync with Money Manager)
The two apps can't talk to each other directly, so sync works through backup files.
1. **Money Manager → Pocket Ledger:** in Money Manager tap **More → Backup → Export**, then in Pocket Ledger tap **Pick Money Manager backup**.
   New, edited and deleted entries are merged in, and entries you made in Pocket Ledger are kept.
2. **Pocket Ledger → Money Manager:** tap **Create file for Money Manager**. You get a `.mmbak` file.
   In Money Manager tap **More → Backup → Restore** and pick it.
   Always do step 1 just before this one. Restoring replaces Money Manager's data with the file.

If both apps changed the same entry, the most recent change wins.
Keep your original Google Drive backups until you've checked the first sync worked.

## Live site
**https://bhagyawijenayake.github.io** (GitHub Pages, repository `Bhagyawijenayake/Bhagyawijenayake.github.io`)

To publish an update, commit and push from the `app` folder. GitHub Pages rebuilds in about a minute.
Everyone gets the update the next time they open the app.
```
git add -A
git commit -m "describe the change"
git push
```
Whenever files change, raise the version in **both** places: `APP_VERSION` in `js/app.js` and `CACHE` in `sw.js` (`pocket-ledger-vN`).
Keep `.well-known/assetlinks.json` and `.nojekyll`: the APK needs them.

## Try it on this PC
```
node tools/serve.js
```
Then open http://localhost:8080.

## Put it on your Android phone
A phone can only install it from an **https** link. You can host this `app` folder for free on one of these:
1. **Netlify Drop**: go to app.netlify.com/drop and drag the `app` folder onto the page. You get an https link.
2. **GitHub Pages**: upload the folder to a GitHub repository, then turn on Pages in its settings.

Then on the phone:
1. Open the link in **Chrome**, tap **⋮ → Add to Home screen / Install app**.
2. Open the app, go to **More → Import .mmbak backup** and pick your newest backup (from the Google Drive `MoneyManager` folder).
3. Every so often, use **More → Save backup file** so you have a copy if the phone is reset.

## Want a real APK file later?
Put the https link into **pwabuilder.com**, choose **Android**, and it builds an installable APK/AAB for you.

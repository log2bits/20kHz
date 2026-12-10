# Update log mockups

Three ways to show when the database was updated and what came in, so people can see it's kept up to date. `build.py` draws them with the app's real colors and fonts and made-up updates. Each `.png` is a screenshot at 1440 by 900.

- **U1, a workspace** (`u1-workspace.png`). Updates on the rail. The column has the database's totals and when it updates. The right side lists each update with how many curves came in and from where, and the picked one lists its new curves.
- **U2, a panel from the Library** (`u2-panel.png`). A line under the search says when the database was last updated, and "What's new" opens a floating panel with the totals and recent updates.
- **U3, a page** (`u3-page.png`). A plain web page at its own address, like a changelog.

I picked U1, with U2's line in the Library pointing to it. U1 gives the log a real place in the app and uses the same dense tables as Library and Measure, so an audiophile can dig into which curves came from which site. The line in the Library is what most people will see, and "updated today" says the site is kept up to date without opening anything. U3 reads like a website in what's otherwise an app, and it needs its own route.

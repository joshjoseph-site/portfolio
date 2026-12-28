# Josh Joseph — Portfolio

A static site with no build step: HTML, CSS and JavaScript, plus one JSON file of project data.
It runs on GitHub Pages or any static host.

```
index.html             the page (edit this one)
<project>.html         one copy per project address, e.g. matrix.html; written by the script
404.html, sitemap.xml  also written by the script
css/style.css          layout (desktop + mobile)
css/fonts.css          @font-face rules for the typeface
js/main.js             builds the page, scroll sync
js/home.js             the homepage and its move into the index
favicon.ico            browser tab icon (with assets/icon-192.png and assets/apple-touch-icon.png)
js/picture.js          one picture in its box, with any padding or trimming
js/shrink.js           scales big photos to their size on screen, in the background
js/fonts.js            the typefaces offered in the settings
data/categories.json   category order and names
data/projects.json     project data, generated from the spreadsheet
data/settings.json     the site's settings, once you save them in edit mode
assets/previews/       pictures for shared links, written by the script
fonts/                 font files (kept separate, not embedded)
assets/josh-joseph.png the portrait in the About section
assets/samples/        placeholder images (Active Partition)
images/                your media: one folder per project (you add these)
tools/sheet_to_json.py spreadsheet → data/projects.json, project pages, sitemap
tools/edit.py          edit mode: drag and drop on your own computer
tools/editor/          the edit mode's own files, settings panel included
tools/read_xlsx.py     reads the Excel file for the script above
tools/media_size.py    reads picture and video sizes for the script above
tools/old-cargo-urls.txt addresses from the old Cargo site
```

## Preview locally

The page loads `data/projects.json`, so it has to be served, not opened with a double-click:

```
cd portfolio
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Publish on GitHub Pages

1. Create a public repository and upload the contents of this folder, with `index.html` at the top level.
2. In the repository, go to **Settings → Pages → Build and deployment**, choose **Deploy from a branch**, then pick `main` and `/ (root)`.
3. To use joshjoseph.xyz, enter it under **Settings → Pages → Custom domain**, then point the domain's DNS at GitHub Pages, as GitHub's instructions on that page describe. The project addresses assume the site sits at the root of the domain. If it lives anywhere else, for example at `username.github.io/repo/`, set `SITE_URL` and `BASE_PATH` at the top of `tools/sheet_to_json.py` and run it again.

## Project addresses

Every project has its own address, and projects from the old Cargo site keep theirs. For example, joshjoseph.xyz/matrix opens the site scrolled to Matrix, so old links, bookmarks and search results keep working. As you scroll, the address bar and the tab title follow the project on screen.

- The addresses come from `tools/old-cargo-urls.txt`, matched to projects by title (with or without a leading "The", so /oracle-of-pieces finds *The Oracle of Pieces*). Projects that weren't on Cargo get an address made from their title.
- /about opens the site with the About section up, so the old About link keeps working too.
- Old addresses with no project (/prints-and-illustrations, /homepage-image-index) forward to the homepage, and so does any unknown address.
- The script writes one page per address (`matrix.html`, which GitHub Pages serves at /matrix), each with its own title, description and share preview, plus `sitemap.xml`. **After editing `index.html`, run the script again** so those copies match.
- `python3 -m http.server` doesn't serve addresses without `.html`, so when previewing locally, open `localhost:8000/matrix.html`.

## Adding your photos and videos

1. Put your project folders inside **images/**. Each project has its own folder, named like the project's Title in the sheet. Differences in capitals, punctuation or straight vs. curly quotes don't matter.
2. In Terminal, from the site folder, run:
   ```
   python3 tools/sheet_to_json.py
   ```
   Without a sheet, the script keeps the current project data and only re-attaches media. Each project gets every image (.jpg .png .gif .webp .avif) and video (.mp4 .webm .mov .m4v) in its folder, in filename order (`2` comes before `10`). Projects without a folder keep the sample images.
3. The script lists any folder it couldn't match, any project without a folder, and any file browsers can't show (.heic, .tif, .psd and similar; export those as .jpg or .mp4). It also flags any file over GitHub's 100 MB limit.

**Carousels:** put a folder inside a project's folder, for example `images/Pipeface/05 spreads/`, and everything in it becomes one carousel. It takes that folder's place in the filename order. The carousel shows one picture at a time and cuts to the next every 3 seconds, with no animation. Clicking the left half goes back one, and clicking the right half goes forward one. Each click restarts the 3-second count. Letters (A B C …) are stacked beside it, in the number column on desktop and in the left margin on phones. The current letter is at full strength and the others are dimmed. Click a letter to go straight to that picture. The shortest picture, at full column width, sets the height; the others are scaled to that same height, so a tall picture never towers over the rest. A subfolder holding a single file just shows that file. The delay is `CAROUSEL_DELAY` in `js/main.js`.

Videos and GIFs play automatically, muted and looping, with no controls. Videos only play while they're on screen. Media near the screen loads after a short pause and never while the page is jumping between projects, so quick scrolling stays smooth. On desktop, photos much larger than their place on the screen are scaled down by the browser in the background; the files themselves are never changed. Around 2500 px wide is plenty for any screen, and makes them load sooner. For .mp4, H.264 plays in every browser; .mov files may not play in Firefox.

The script also records each file's width and height (nothing extra to install), so the page reserves the right space before anything loads and clicking a project always lands on it. **Run it again whenever you add or replace media.** It reports any file whose size it couldn't read; the page measures those once, when they first load, and remembers them in that browser.

### Putting pictures in order

Everything is shown in name order, so a number at the start decides:

```
images/
  Pipeface/
    01 cover.jpg
    02 detail.jpg
    03 spreads/          a folder is a carousel, and takes its place in the order
      01 first.jpg
      02 second.jpg
    04 back.mp4
```

Use two digits. The project folder itself keeps the project's exact title, without a number. After renaming by hand, run `python3 tools/sheet_to_json.py`.

### Edit mode: drag and drop instead

```
python3 tools/edit.py
```

This opens the site from your own computer with an **Edit** button at the bottom right. Click it and the image column turns into small tiles of the current project; choose another project in the index on the left. Drag pictures into order, drag them in or out of a carousel, make a new carousel, drag the categories into order, or drag the projects into order within their category (the row *Order in …*; clicking a project there opens it). **Save** renames the actual files and folders with the numbers above and rebuilds the site; **Undo last save** puts the names back. Every rename is also written to `tools/rename-log.txt`.

**Delete:** the ✕ on a picture (or on a whole carousel) marks it, and it moves to a box at the bottom; click its ✕ there, or drag it out, to keep it after all. On **Save**, the files move to `images/.removed/<project>/`. Nothing is erased, so empty that folder yourself when you're sure. Its name starts with a dot, so Finder hides it: press **Cmd+Shift+.** inside `images` to see it. The site ignores it, and git leaves it out; if you upload by dragging files onto GitHub's website, don't include it.

**Padding:** click a picture (Shift- or Cmd-click for several, or a carousel's title bar for all of its pictures), then move the sliders (videos play while they're selected): *Horizontal* for left and right, *Vertical* for top and bottom. To the right adds a white or black edge; to the left trims. **Link** moves both together. The large view below shows the result. **Save** writes it to `display.txt` in the project's folder, which you can also edit by hand, followed by `python3 tools/sheet_to_json.py`:

```
cover.jpg = 8 white
detail.jpg = 10 x 3 white
spreads/first.jpg = 5 black
back.jpg = -4
sketch.jpg = not featured
poster.jpg = 8 white, not featured
```

The number is a percentage of the picture's width. One number is for all four sides; two are left and right x top and bottom, so equal numbers give an even edge. Names are written without their ordering number, so the lines still match after reordering. The pictures themselves aren't changed. Upload `display.txt` or leave it out; the site reads the values from `data/projects.json`.

**Featured:** every picture has a *Featured* tick, on to begin with. Untick it to keep that picture off the homepage; it still shows in its project. With several pictures selected, one tick changes them all. Save writes `not featured` in the same `display.txt`. If everything is unticked, the homepage shows all of them. (The sheet's Featured column is separate: it decides which projects are on the site.)

**Undo last save** covers deleting, padding and Featured too, for as long as `edit.py` keeps running.

Then upload the changed files to GitHub. Edit mode is not part of the public site: it only exists while the script runs, and only your own computer can reach it. Stop it with Ctrl+C.

## Category order

`data/categories.json` holds the order of the categories and any names to replace (sheet name → name on the site). Change it by hand and run `python3 tools/sheet_to_json.py`, or drag the categories in edit mode. A category that is new in the sheet is added at the end; rows without a category are shown last, under "Other".

Projects run newest first within a category until you drag them into another order in edit mode. That order is kept in the same file, under `projects`, and stays when you replace the sheet. A project added later goes in by its date. To go back to newest first, remove that category's list from the file.

## Updating the content, or replacing the sheet

The site never reads the spreadsheet itself, only `data/projects.json`, which the script makes from it. So a new version of the sheet and a completely different one work the same way:

1. In Google Sheets, choose **File → Download → Microsoft Excel (.xlsx)**. The script reads it by itself, with nothing to install, and keeps italics from the Description and Meta columns. A .csv file works too, but can't hold italics.
2. In Terminal, from the site folder, run the script with that file (you can type the first part and drag the file into the window):
   ```
   python3 tools/sheet_to_json.py ~/Downloads/your-sheet.xlsx
   ```
   This replaces all project data, matches the media folders to the new titles, and rewrites the project pages. It lists any media folder without a project and any project without a folder.
3. Upload the changes to GitHub: `data/`, the `.html` files and `sitemap.xml`, plus any new media.

The first row has to hold the column names; their order doesn't matter, and extra columns are ignored. If the sheet has no Title or Featured column, the script says so and changes nothing. Renaming a project changes its address, unless the new title still matches one of the old Cargo addresses.

Running the script **without** a file keeps the current project data and only refreshes the media and pages.

Only rows with **Featured = TRUE** are published (add `--all` to include everything).
Projects are grouped by category (see *Category order* above) and sorted newest first within each. An **Order** column, if you add one, overrides this; an order you drag together in edit mode wins within its category.

### Columns

| Column | Used for |
| --- | --- |
| Featured, Category, Title | which projects appear, and where in the index |
| Date | the year line, and the order within a category (`October 2024`, dates, plain years and ranges like `2018-2022` all work) |
| Meta | type, technique and size; each line break in the cell starts a new line |
| Description | the text; each line break starts a new paragraph |
| Media | image filenames inside `images/`, separated by commas or line breaks, e.g. `active-partition/01.jpg, active-partition/02.jpg` |
| Link | adds a "View project" link under the details |
| **Dimensions** *(new)* | e.g. *5.5x3.8 in* |
| **Details** *(new)* | any further lines, e.g. *Perfect bound*; separate several with line breaks or `\|` |
| **Order** *(new, optional)* | a number that overrides the automatic order |
| **ObjectWidth**, **ScaleSegment** *(new, optional)* | match the checker scale to the object (see below) |

While **Media** is empty, a project borrows images from `assets/samples/` (Active Partition gets all of them).

### Checker scale

The checker scale is not shown by default; turn it on with **Picture labels → Checker** in the settings panel. Each project's checker scale is the size in the Figma, and it floats alongside the project's images.
If you fill in **ObjectWidth** (the real width of what the first image shows) and **ScaleSegment** (the real length of one checker square, in the same unit), the squares are resized to that object's true scale at the size it's displayed.

## Homepage

The root address opens on one random picture or video at a time, full screen, changing every 4 seconds. Every picture and video from the project folders that is ticked *Featured* in edit mode (all of them, to begin with) is used once before any repeats. A video plays from its start for those 4 seconds, muted, and loops if it's shorter. **Home**, **Index** and **About**, beside the name, go to the homepage, the projects and the About section; the current one is darker. On phones, tapping **Index** while already in the projects opens the list of all of them. Project addresses and /about skip the homepage.

- **Desktop:** scrolling moves between the homepage and the index view. The move follows the scroll directly, and once you let go it carries on to the end by itself, so it never stops halfway. Scrolling up again at the top of the index goes back. **Homepage transition** in the settings panel chooses between *Scale images* (large on the homepage, shrinking on the way) and *Move only* (the size they have in the image column throughout).
- **Phones:** the homepage is the first screen of the page, under the pinned name line. The browser snaps between it and the first project.

The settings for the desktop feel are at the top of `js/home.js`: `LET_GO` is how short a pause counts as letting go, `PULL` is how strongly the move finishes itself, `COMMIT_UP` how far up someone has to scroll before letting go returns to the homepage, and `AUTOPLAY` how long each picture stays (phones too).

## About section

Clicking the name or "About" slides the section up from the bottom, and the bracket shortens to make room. Clicking either again, clicking any other button on the page (such as a project title), or pressing Escape puts it away. The speed is `ABOUT_MS` in `js/main.js`. On phones the name and role are one line pinned to the top of both the projects and the index, and the section opens beneath it as one column; a tap anywhere outside closes it.

The text and links are in `index.html`, in the part marked *About*; the photo is `assets/josh-joseph.png`. After editing the text, run `python3 tools/sheet_to_json.py` so every project page gets the change.

## Settings

The settings panel exists only in edit mode: click **Edit**, then **Settings** (or click the photo in **About** three times). Changes show at once, in your browser only. **Save for all visitors** writes them to `data/settings.json` and into the pages; upload the changed files afterwards.

- **Typeface**: ABC Marfa. **+ Upload font** adds a .ttf, .otf, .woff or .woff2 to the list. This only happens in your own browser and isn't part of *Save for all visitors*; the font is kept after a reload if it's small enough.
- **Index motion**: *Animate* drives the index directly from the page scroll. The next title rides on the top edge of its images, pushes the open entry shut and docks at the top of the bracket. If an entry is taller than the bracket, its description first scrolls up while its number, title and details stay pinned. *Snap* switches entries all at once when the next images reach the top.
- **Picture labels**: *Number* (the default: the project's number beside its pictures; desktop only, since the phone header already shows it), *Checker* (the checkered scale) or *Off*.
- **Padding**: the outer margins of the desktop columns, as a percentage of the original Figma design. The default is 80%.
- **Line spacing**: the leading of all site text and the index rows, as a percentage of the Figma design. The default is 100%.
- **Image background**: the colour of the image column, and of the whole page on phones. Black by default; choose white or pick any colour. On light colours, the text there turns black.
- **Image loading**: pictures that are loaded before you reach them are simply there. This is about the ones that arrive while their gray rectangle is already in view, as after scrolling very far very fast: *Fade in* (default) or *Appear*. The fade takes 90 ms (`FADE` in `js/main.js`).
- **Load images**: *Further ahead* (default) loads about five screens' worth in both directions, plus the first pictures of the neighbouring projects. *Only nearby* loads about one screen ahead, which uses less data. The numbers are under `REACH` in `js/main.js`.
- **Index layout**: *One bracket* puts every project under a single fixed pair of brackets, which ends at the last entry. *By category* gives each category its own pair, with a blank line between categories (desktop only). The top of the current category's bracket stays pinned at the top while its projects scroll by.
- **Other categories** (By category only): *Hide* folds every category except the current one down to its label alone. Categories open and fold with the scroll.

On phones, tapping a project's number or title opens the index, white on black, with every entry closed. Choosing a project goes straight to it.

Scrolling over the left column turns through the entries like a dial with clicks. Each entry holds a little before it gives, takes the same amount of scroll whatever its length, and settles into place; let go in between, and it falls to one side. One click of a mouse wheel is one entry. A description too long for the column scrolls to its end first. The pictures speed along to keep pace. The feel is set by three numbers in `js/main.js`: `CLICK` (how much scroll one step takes), `GRIP` (how firmly an entry holds) and `TIP` (how far you have to turn before it goes on by itself). Scrolling over the pictures is free, as before. Clicking a title jumps to it in under a second, and clicking a category's name to its first project; any scroll, touch or key press stops the jump.

To add a typeface to the site permanently, put the file in `fonts/`, add an `@font-face` to `css/fonts.css`, and add an entry to `js/fonts.js`.

## Search engines and shared links

`tools/sheet_to_json.py` (and every save in edit mode) also writes, for the homepage, About and each project:

- **The text as plain HTML**, with links to all projects. It's what search engines read first, and what visitors without JavaScript see. Everyone else sees the normal layout.
- **A link preview**: title, text and picture. A project uses its first still picture, as a JPEG in `assets/previews/` (made with `sips`, which every Mac has). The homepage uses the first project's; to choose another, add `assets/preview.jpg` (1200 x 630 px works everywhere) and run the script. About uses the portrait.
- **Structured data** that tells search engines who made the work. The profile links come from the About section.

In `index.html` these stand between the lines `<!-- head: … -->` / `<!-- /head -->` and `<!-- text: … -->` / `<!-- /text -->`. Leave those lines in place; what's between them is replaced each time.

## A note on the fonts

The included ABC Marfa files are Dinamo's **trial** versions. Trial licenses usually allow private testing only, not publishing on a public website or putting the files in a public repository. Check the license, or buy a web license, before the repository goes public.

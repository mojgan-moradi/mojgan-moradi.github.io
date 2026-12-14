# Mojgan Moradi: academic website

Source for my personal website. It is plain HTML, CSS and JavaScript, with no build step and no libraries.

| File | What it holds |
| --- | --- |
| `index.html` | All page content |
| `style.css` | Colors, type and layout, including dark mode |
| `js/model.js` | The interactive building model at the top of the page |
| `js/site.js` | Publication search and filters, citation copying, the experience timeline, navigation |
| `assets/CV_Mojgan_Moradi.pdf` | The CV behind the "Download CV" link |

To update the site, edit `index.html`, commit to `main`, and GitHub Pages republishes it.

To add a publication, copy an existing `<li data-topics="...">` block and change its text. Topics are `digital`, `circular`, `performance` and `ai`; leave `data-topics` empty if none apply. The counts and filters update themselves. To update the PDF, replace the file in `assets/` and keep the same name.

# Closet Sort

A simple, phone-friendly web app for sorting a wardrobe. Photograph each item, decide whether to **keep**, **sell** or **donate** it, get a suggestion on where to sell, and shuffle outfits from the clothes you're keeping.

**Live app:** https://yourusername.github.io/closet-sort/ *(replace with your own link)*

## Features

- **Add items**: take or choose a photo, then pick a category, main color, brand, style, condition and roughly what you paid.
- **Your closet**: a photo grid you can filter by All, Undecided, Keep, Sell or Donate.
- **Sell or donate suggestion**: each item gets a suggestion with a one-line reason, plus where to sell it (for example Poshmark, Depop, eBay, ThredUp, The RealReal or Facebook Marketplace). It's only a suggestion; you make the final choice.
- **Outfit maker**: shuffles an outfit from items marked Keep. Neutral colors go with anything, and it avoids pairing two bold colors. Lock a piece you like and shuffle the rest, then save outfits you want to remember.
- **Backup**: download your closet as a file and restore it later or on another device.
- **Home screen app**: add it to your phone's home screen and it opens full-screen with its own icon.

## Privacy

- Everything runs in your browser. There's no server, no account, no AI service and no secret keys.
- Your photos and closet details are saved **only on your device**, in the browser's built-in storage. Nothing is uploaded.
- Photos are shrunk before saving so hundreds of items fit on a phone.
- Headings and text use free Google Fonts, which load from Google when you're online. Without a connection, similar built-in fonts are used.

## Using it on your phone

1. Open the live app link.
2. Add it to your home screen:
   - **iPhone (Safari):** tap **Share**, then **Add to Home Screen**.
   - **Android (Chrome):** tap **⋮**, then **Add to Home screen** or **Install app**.
3. Open it from the home screen icon from then on.

> **Note for iPhone:** the home screen app keeps its own storage, separate from Safari. Items added in one won't appear in the other, so stick to one, ideally the home screen icon.

> **Back up now and then.** Clearing your browser data or switching phones erases your closet unless you've downloaded a backup. Tap **Backup** in the top corner.

## How the suggestions work

The app uses simple, fixed rules, so the same answers always give the same suggestion:

- **Leans toward selling:** new or like-new condition, a higher original price, a designer brand, or a trendy or vintage piece.
- **Leans toward donating:** worn or flawed items (unless they're valuable designer pieces) and low-cost basics.
- **Where to sell:**

  | Type of item | Suggested sites |
  | --- | --- |
  | Designer or luxury | The RealReal, Vestiaire Collective |
  | Trendy or vintage | Depop, Poshmark |
  | Shoes or coats worth $60+ | Facebook Marketplace, eBay |
  | Everyday mid-range brands | Poshmark, eBay |
  | Least effort (non-designer) | ThredUp (mail-in, lower payout) |

You can change these rules in the `suggest` function in `app.js`.

## Files

| File | What it does |
| --- | --- |
| `index.html` | The main page |
| `style.css` | Base layout and styles |
| `themes/sage.css` | The Sage cottage design the app uses |
| `app.js` | All app logic: saving, suggestions, outfits, backup |
| `manifest.webmanifest` | App name, icon and full-screen setting for home screens |
| `icons/` | Home screen icons (iPhone and Android sizes) |
| `design-preview.html` | Optional: compares the app's designs side by side with sample clothes |
| `themes/blush.css` | Optional: an alternative pink design, not used by default |

There's no build step: these are plain HTML, CSS and JavaScript files.

## Publishing with GitHub Pages

1. Upload all the files above to a public repository.
2. Go to **Settings**, then **Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then branch **main** and folder **/ (root)**, and click **Save**.
3. After a minute or two the app is live at `https://yourusername.github.io/<repository-name>/`.

To update it, upload the changed files again (**Add file**, then **Upload files**). Changes appear within a few minutes.

## Limitations

- Data lives on one device in one browser, so use Backup to move it.
- Category and color are chosen by hand; the app doesn't read photos.
- Selling sites are suggestions only. The app doesn't check current resale prices.

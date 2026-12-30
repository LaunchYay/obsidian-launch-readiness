# Launch Readiness, for Obsidian

Looks at your home page the way a stranger, a chat app and a search engine get it, and writes what it finds into a note: what to mend before you launch, what to look at yourself, and what is fine. The points to mend are tasks, so you can tick them off.

On the day of a launch most people meet a product as a link: in a chat, a list, a search result. What they see there comes from a few lines in the page's head and from the HTML that the server sends. You can't judge that by looking at the site in your own browser.

## How to use it

Run the command **Check a home page** and give it a published page, or your own local server such as `http://localhost:3000`. A note opens with the outcome. Run the command again from that note, and the address is filled in already.

## What it looks at

- the title and the description, and whether the title is still a template's
- the share picture: does it open, and how large and how heavy is it really
- `noindex`, in the page and in the headers
- a canonical address that points to another site or a test address
- whether `robots.txt` keeps Googlebot, Bingbot or OAI-SearchBot, the robot of ChatGPT's search, out of the page
- how much text the server sends without scripts
- the main heading, the phone view, the language, the icon
- the site's own links that answer with an error, and links to nowhere
- words that may be left from a template
- whether a visitor finds a price, the terms, the privacy page and a way to reach you

It gives no score, and it can be wrong: a point under **To look at yourself** may be fine for your page.

## Network use

Only when you run the command, it asks for the page you name, its share picture, its `robots.txt`, its icon and up to 25 of its own links. The share picture can stand on another host; then that host is asked for it too, and so is any host a page or link sends on to. Nothing goes to us. There is no account, no payment and no telemetry. The last address you typed is kept in your vault.

It works on the desktop only, because on a phone a plugin can't see where a page sends it on to.

## Work on it

```sh
npm install
npm run build
npm test
```

The rules are those of [launch-readiness](https://github.com/LaunchYay/launch-readiness), the same check for the terminal and for a build. The tests hold this plugin against every made-up page of that repository, and `tests/real.py` uses it in a real Obsidian.

Made by [LaunchYay](https://launchyay.com), where founders launch together every Tuesday, with the help of an AI agent. The check is for a launch anywhere. MIT licence.

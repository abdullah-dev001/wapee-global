# Demo pages for sales

Make a ready booking page + one-page website for a salon you found, at `wapee.online/<slug>`, and send it to the owner ("your booking page is ready"). If they say yes, hand it over with one command.

Keys come from `~/.wapee-e2e/prod.env` / `dev.env` (same files as the smoke test). Prospect files (`demos/<slug>.json`) are **not** committed: only `_template.json` and `example-*.json` are in git.

## 1. Make the file

Copy `_template.json` to `demos/<slug>.json` and fill it from Google Maps / Instagram.

| Field                                                                                            | Notes                                                                                                                 |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `name`                                                                                           | Required.                                                                                                             |
| `slug`                                                                                           | Optional. Made from the name if empty (max 47 characters). This is the link: `wapee.online/<slug>`.                   |
| `category`                                                                                       | `ladies_salon` · `barbershop` · `spa` · `nail_lash` · `clinic`                                                        |
| `city`                                                                                           | Required. Also the location name.                                                                                     |
| `country`, `timezone`, `currency`, `vat_rate`                                                    | Default `AE`, `Asia/Dubai`, `AED`, `5`.                                                                               |
| `address`, `google_maps_url` (https), `phone`, `whatsapp` (+971…), `instagram` (@handle or link) | Optional. Shown on the website.                                                                                       |
| `logo`                                                                                           | Optional. An image URL or a local file (JPEG/PNG/WebP, max 5 MB). If it fails, the demo is still made (warning).      |
| `brand_color`                                                                                    | Optional, like `#1f3a5f`.                                                                                             |
| `hours`                                                                                          | Every day: `{ "open": "10:00", "close": "22:00" }` or `"closed"`. Days: mon tue wed thu fri sat sun.                  |
| `services`                                                                                       | At least one: `{ "name", "category", "duration_min", "price" }`. Price in normal money (`55.5` = AED 55.50).          |
| `staff`                                                                                          | Optional `[{ "name": "Ali" }]`. Empty = two generic people (e.g. "Stylist 1", "Stylist 2") working the opening hours. |
| `about`                                                                                          | Optional. Empty = a short neutral sentence from the category and city.                                                |

| `hero_image` | Optional. Hero photo: an image URL or a local file (JPEG/PNG/WebP, max 25 MB). Resized to 1920 px wide, JPEG quality 80, shown under a dark teal overlay. Empty = `demos/assets/hero/<category>.jpg` if that file exists, else the brand colour. |
| `tagline` | Optional. Short line under the business name in the hero (max 300). Empty = "<Category> in <city>". |
| `about` | Up to 2 paragraphs: separate them with a blank line (`"\n\n"` in JSON). |
| `highlights` | Optional. 3–4 short texts (max 80 each), shown as chips in the hero, e.g. `["Walk-ins welcome", "Free parking", "Open late"]`. |
| `chat_greeting` | Optional. First message of the booking chat (max 300). Empty = a short welcome with the business name. |
| `chat_faqs` | Optional `[{ "q": "…", "a": "…" }]`. Empty = 4 safe questions that only point to the buttons in the chat. Only add facts you know are true. |

Website order: hero (photo, tagline, highlights) → about → services → contact (address, Google Maps link, opening hours, WhatsApp and call buttons).

Default hero photos: put `barbershop.jpg`, `ladies_salon.jpg`, `spa.jpg`, `nail_lash.jpg`, `clinic.jpg` in `demos/assets/hero/`.

Mistakes are listed clearly (all of them at once) and nothing is created.

## 2. Commands

```
npm run demo:create -- --file demos/<slug>.json --env=prod
npm run demo:create -- --file demos/<slug>.json --env=prod --force     # update an existing demo
npm run demo:list   -- --env=prod
npm run demo:claim  -- --slug <slug> --email owner@example.com --env=prod
npm run demo:delete -- --slug <slug> --env=prod
```

Try anything on `--env=dev` first. Example: `npm run demo:create -- --file demos/example-dubai-barber.json --env=dev`.

## What a demo does

- Website `wapee.online/<slug>` and booking page `wapee.online/<slug>/book`, with a top banner: "This is a free demo page made for {name} by Wapee… Message us on WhatsApp" (opens WhatsApp to our number, `src/config/demo.ts`).
- The booking chat is on (greeting + questions). It books up to the last step like the page; leaving a message is refused the same way, and typed questions (AI) are always off on a demo. Run an older demo again with `--force` to give it the chat. A claimed demo keeps the chat settings.
- Booking works until the last step, then says "This is a demo — online bookings are not live yet." No appointment, no email. The server refuses it too.
- Not indexed by Google. Expires after 30 days (`--days N` to change), then shows "This demo page has expired" with the same WhatsApp link.
- Owner account `wapeeglobal+demo-<slug>@gmail.com`; its password is only in `~/.wapee-e2e/demos.log`. Nothing is emailed.

## Claim (they said yes)

`demo:claim` creates their account, adds them as Owner, sends the normal "reset your password" email (that is how they set their password; tell them on WhatsApp to look for it), starts a normal **14-day trial from today**, keeps services / staff / hours / website, and deletes the demo owner. If the email already has a Wapee account, claim stops and changes nothing.

# Design

Goal: feels instantly familiar to a WhatsApp user, under our own brand. Do not use WhatsApp's name, logo or wallpaper art.

## Tokens (light / dark)
- header `#0F6E5C` / `#202C33`
- canvas `#EFEAE2` / `#0B141A`
- outgoing bubble `#D9FDD3` / `#005C4B`
- incoming bubble `#FFFFFF` / `#202C33`
- accent `#00A884`; read tick `#53BDEB`
- Font: system UI stack. Timestamps 11px inside the bubble, bottom right.

## Layout
- Desktop: chat list 30% (min 320px), conversation 70%. Phone: one pane with back button, safe-area insets, composer stays above the keyboard.
- Bubble tails on the first of a group, date chips, "typing…" in the header, scroll-to-latest button, attachment sheet, chat search.
- User ticks: clock = sending, one = sent, two = processing, blue = answered.
- **Message info** (menu on any reply, as in WhatsApp): route taken, sources with quoted section, check result, tokens, latency. Cost shows for admins only.
- Job cards: title, company, score, matched and missing skills, portal link.

## First 30 seconds
No login wall for the chat. Open with a short welcome, three tappable questions, and "Try a sample resume".

## Libraries
HeroUI v3 for dialogs, menus, tabs and inputs. Chat bubbles are custom. At most one free Aceternity effect, on the admin sign-in. No animation on messages beyond a short entrance.

## States
Every screen has loading, empty, error and rate-limited states that say what to do next.

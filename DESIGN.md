# ReservistGO design rules

The rules the app follows. Keep new screens and changes to them. Values live in `css/styles.css` (`:root`) and `PAL` in `js/utils.js` (for SVG, which cannot read CSS variables).

## Colour

| Token | Value | Use |
|---|---|---|
| `--ink` | #161f30 | Headings, main text |
| `--ink-2` | #5c6678 | Secondary text, and grey text on tinted backgrounds |
| `--muted` | #667085 | Hints and captions on white only |
| `--muted-on-dark` | #9aa3b2 | Grey text on the navy cards and day bar |
| `--blue` | #2f5fd0 | Main actions, links, selected state |
| `--green` | #1a7a50 | Present, success |
| `--red` | #b0342a | Absent, errors, destructive actions |
| `--amber-text` | #8f5c10 | Warning text (late, pending notes) |
| `--amber-solid` | #9a6512 | Warning dots and the late step marker. Never a main button |
| `--whatsapp` | #1a7f4b | The WhatsApp logo tile only. WhatsApp buttons are blue like every other main button |

- Text must reach 4.5:1 against its background. Check gradients against their lightest stop.
- Don't type new hex colours for text. Use a token.

## Text

- Seven sizes only: 12 (labels, badges), 13 (body, row text), 15 (main buttons, intros, emphasis), 18 (screen and sheet titles), 24 (stat numbers, page headings), 28 (login hero), 48 (clock, meal count).
- Every input, select and textarea uses 16px text so iPhones don't zoom in on focus. 16px is for text boxes only.
- Monospace (IBM Plex Mono) only for the clock, times of day and contact numbers. Everything else is IBM Plex Sans; numbers that line up use `font-variant-numeric:tabular-nums`.
- Capitalisation: Title Case for screen titles, nav tabs, section headings, field labels, stat labels, buttons and tabs. Sentence case for body text, hints, errors, toasts and empty states. Keep SPF, DHQ, GPS, MC and NRIC as written.
- Section headings inside cards are small caps eyebrows (`.text-label`). Field labels are never all caps: they use `.text-field-label` above the field. Placeholders give an example, not the label.

## Words

| Use | Not |
|---|---|
| Reservist | PNSmen, Res |
| Admin (the role on labels, badges, headings) | Supervisor. In sentences to reservists, "your supervisor" means the person in charge and stays |
| Leave (tab, button, form); MC is a leave type | Absence |
| Check In (button), Check-In (tab, noun), Check Out, check-out (noun in a sentence) | Clock In, Sign In |
| Personnel (People sub-tab) | Roster (that is the bottom tab) |
| Present, Leave, Absent, Pending, Total (stat labels everywhere) | Checked in, Logged, MC / Leave |

## Corners

`--r-xs` 4px (badges) · `--r-sm` 8px (buttons) · `--r-md` 12px (inputs, search) · `--r-lg` 16px (cards, sheets) · `--r-pill` (chips and status pills only, never a card).

## Buttons: three sizes

Every button uses one of these classes. The class sets the visible height. The touch area is always at least 44px through an invisible `::after`, so a button never has to look 44px to be easy to tap.

| Class | Height | Use |
|---|---|---|
| `b-lg` | 48px | Full-width main buttons: Locate Me, Submit Request, Log In, Request Leave, Check Again, Log Out. 12px corners, 15px semibold, blue (department colour) |
| `b-md` | 40px | Buttons inside rows, cards and the admin header: note, Absent, Edit, Approve/Decline, Bulk, +, Cycle, day arrows. 8px corners, 13px semibold |
| `b-sm` | 32px | Filter chips, sort and mark buttons, tabs, Excel, Prev/Next |

- Add `b-icon` for square icon-only buttons (40×40 or 32×32), and only where the icon is universal (+, arrows, note). Anything else gets a text label (Reset Password, Remove).
- One main colour: blue (or the department colour). Red only for destructive actions. No navy, amber or green main buttons.
- Use `hit44` for text links that need a touch area but no box (Rename Cycle, Forgot Password?).
- Buttons side by side in a row are the same size class.

## Chips, search, close

- **Filter chips:** always `Utils.chip(active, accent)` with `b-sm`. Pill shape, white with grey border, department colour when selected.
- **Search boxes:** always `.search-field`. 40px, search icon left, 16px text, `.search-clear` (32px) on the right.
- **Close buttons on sheets and dialogs:** `.btn-circle`, a 32px grey circle. Banner dismiss ×: `.btn-dismiss` (28px, plain).
- **Sheets and dialogs:** `role="dialog" aria-modal="true"` and an `aria-label` that matches the title.

## Layout

- Admin header: one sticky row with the cycle picker (and the department picker for Masters). Pick a date by tapping the date in the day bar.
- One search per screen.

- Check every screen at 430px, 375px and 320px. Nothing may scroll sideways. Names may shorten with … but must not drop to one or two letters. Move buttons to their own line instead.
- No box inside a box. Separate sections inside a card with a 1px divider.
- No coloured stripes (`border-left` thicker than 1px) on rows, cards or callouts. Status is shown with a pill.
- Respect reduced motion. Spinners pulse instead of spin, and nothing slides.

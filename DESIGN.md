---
name: Support Operations Console
description: Every decision is a till receipt.
colors:
  ink: "#33091a"
  muted: "#7d475a"
  ox: "#5a0f2b"
  ox-deep: "#470a20"
  ox-lift: "#7b2145"
  ox-pale: "#f7c8d4"
  pink: "#ffd9e2"
  pink-deep: "#ffc2cf"
  blush: "#fff2f5"
  paper: "#ffffff"
  line: "#f9dde4"
  line-strong: "#efb0c0"
  control: "#b0607a"
  tomato: "#d9331a"
  tomato-deep: "#b8260f"
  mustard: "#ffb81c"
  mustard-soft: "#ffe9b5"
  leaf: "#0a6b43"
  leaf-soft: "#cfeedd"
  crimson: "#a50f35"
  crimson-soft: "#ffdde3"
  cobalt: "#2746b8"
  cobalt-soft: "#dee6ff"
typography:
  amount:
    fontFamily: "Familjen Grotesk, sans-serif"
    fontSize: "3.5rem"
    fontWeight: 700
    lineHeight: "3.5rem"
    letterSpacing: "-0.04em"
  page-title:
    fontFamily: "Familjen Grotesk, sans-serif"
    fontSize: "2.75rem"
    fontWeight: 700
    lineHeight: "2.8rem"
    letterSpacing: "-0.04em"
  proposal:
    fontFamily: "Familjen Grotesk, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: "2.2rem"
    letterSpacing: "-0.03em"
  section-title:
    fontFamily: "Familjen Grotesk, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 700
    lineHeight: "1.6rem"
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Familjen Grotesk, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 500
    lineHeight: "1.4rem"
  label:
    fontFamily: "Familjen Grotesk, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: "1.25rem"
  receipt:
    fontFamily: "Martian Mono, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: "1.5rem"
rounded:
  control: "16px"
  control-lg: "18px"
  bubble: "24px"
  sheet: "28px"
  pill: "9999px"
components:
  button-primary:
    backgroundColor: "{colors.tomato}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control-lg}"
    padding: "10px 20px"
    height: "60px"
  button-primary-hover:
    backgroundColor: "{colors.tomato-deep}"
  button-secondary:
    backgroundColor: "{colors.pink-deep}"
    textColor: "{colors.ox}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.line-strong}"
  button-danger:
    backgroundColor: "{colors.ox}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "44px"
  button-danger-hover:
    backgroundColor: "{colors.ox-lift}"
  badge-waiting:
    backgroundColor: "{colors.mustard}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "4px 12px 4px 8px"
  badge-good:
    backgroundColor: "{colors.leaf-soft}"
    textColor: "{colors.leaf}"
    rounded: "{rounded.pill}"
    padding: "4px 12px 4px 8px"
  badge-bad:
    backgroundColor: "{colors.crimson}"
    textColor: "{colors.paper}"
    rounded: "{rounded.pill}"
    padding: "4px 12px 4px 8px"
  text-area:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "12px 16px"
  receipt:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.receipt}"
    padding: "28px 24px 24px"
---

# Design System: Support Operations Console

## Overview

**Creative North Star: "The Till Receipt"**

The reviewer signs a receipt, and the customer gets a slip for the same decision. The rest looks like shop packaging: an oxblood bar, pink wrapping paper and white sheets.

Reviewers use this for hours, so the queue, the facts and the decision each have a fixed place. The theme is light only.

This file covers how things look. [PRODUCT.md](PRODUCT.md) says who it's for, and [docs/DECISIONS.md](docs/DECISIONS.md) gives the reasons (D67, D69 and D70). The values above come from [`globals.css`](src/app/globals.css).

**Key Characteristics:**
- Receipts with a torn edge that print from a slot.
- Strong, flat colour, with almost no shadow.
- Large amounts, in bold.
- Motion only when something changes or arrives.

## Colors

Oxblood and pink set the scene. The other colours have jobs.

### Primary
- **Tomato:** fills the button for the main action. It also accents loaders, a few icons, the open queue's count and the customer greeting.
- **Oxblood:** the top bar, the receipt slot, customer messages, tool calls and the button that confirms a rejection.

### Secondary
Each status has one colour, and its badge always has an icon and words.

- **Mustard:** waiting, or a reason to stop and look. The softer shade marks a reason that is only the agent's reading.
- **Leaf green:** done.
- **Crimson:** refused, rejected, blocked or failed.
- **Cobalt:** information, and the focus ring. On oxblood the ring is mustard.

States with no result of their own, such as Closed and Answered, get a lighter oxblood badge.

### Neutral
- **Wrapping pink:** the page. Its deeper shade is for hover and secondary buttons.
- **Paper:** sheets and the reviewer's receipts. The customer's slips are pink, because their page is white.
- **Ink and Muted:** main and supporting text.
- **Line:** rules. The stronger shade is for dashed receipt rules, and Control outlines text fields.

### Named Rules
**The Tomato Rule.** A tomato button is the main action. Tomato never means a problem; crimson does.

**The One Meaning Rule.** A status colour keeps its meaning on every screen. Avatars and the logo reuse some of these colours, but they show who or what, not a status.

## Typography

**Body Font:** Familjen Grotesk, for almost everything
**Mono Font:** Martian Mono, at 87.5% width

### Hierarchy
- **Amount** (700, 56px): the figure on a receipt.
- **Page title** (700, 44px): queue names, sign-in and error pages.
- **Proposal** (700, 32px): the proposed action. It drops to 22px when there are several.
- **Section title** (700, 17px): sections of a case. Messages use the same size at normal weight.
- **Body** (500, 15px): the default. Long text stops at 60 to 65 characters a line.
- **Label** (500, 14px): hints, times and field names. Badges use it in bold.
- **Receipt** (400, 13px, mono): lines on a receipt and tool data.

### Named Rules
**The Mono Rule.** Mono is only for receipt lines and tool data. Receipt headings and stamps stay in Familjen Grotesk. Figures that need to line up elsewhere use tabular numerals.

## Layout

Spacing follows Tailwind's 4px scale.

- **Queue:** one white sheet with a table, up to 1600px wide. When the sheet is under 1152px, each request becomes a small grid.
- **Open request:** the queue list (344px), the case, and the decision (392px). Below 1280px the list goes. Below 1024px the decision moves under the facts, with a link to it at the top.
- **Customer chat:** requests and orders on the left (304px), the conversation on the right, and the message box at the bottom. Below 1024px the left column goes, and a "Your orders" button above the box opens the orders in a sheet.

From 1024px, the bar stays put and each area scrolls by itself.

### Named Rules
**The Still Button Rule.** An Approve button must not move because someone else decided another action. Three things keep it still:
- A receipt takes up its full height before it prints.
- With several actions, a decided one keeps its receipt and at least the height of its two buttons.
- Review notes go below all the actions, because they can be long.

**The Container Query Rule.** Write `@max-lg:`, not `max-@lg:`. Tailwind ignores the second without a warning.

## Elevation & Depth

Depth comes from colour: white sheets on pink, and paper sliding out from under the slot. The only shadow is under the panel that confirms a demo reset, because it floats over the page.

## Shapes

- **Pills:** badges, queue tabs, order chips and round icon buttons.
- **Rounded corners:** 16px on buttons, fields and notices, 18px on large buttons, 24px on messages, and 28px on sheets.
- **Message bubbles:** one tighter corner, on the speaker's side.
- **Receipts:** square at the top, with a serrated bottom edge cut by a CSS mask.

## Components

### Buttons
- **Primary:** tomato, for the main action. Approve is 60px high; most others are 44px.
- **Secondary:** deep pink, such as the first Reject button.
- **Danger:** oxblood, for confirming a rejection or a reset.
- **Quiet:** no fill, for Cancel.
- **States:** the fill changes on hover, and the button shrinks slightly when pressed. While waiting it shows a loader and stays at full strength. Other disabled buttons fade to half.

### Chips
- **Badges:** a status icon and a short label in the status colour.
- **Order chips:** pink pills on the welcome screen that add an order to the customer's message.
- **Order list:** each order shows its status in a pill, and opens to print a slip with its items, dates and any refund.

### Cards / Containers
- **Sheets:** white, with no border or shadow. Sections are split by a 2px line.
- **Notices:** a status colour, an icon and a bold title. They rise into place.

### Inputs / Fields
- **Text area:** a 2px outline that turns oxblood on hover and cobalt on focus. An error turns it crimson and adds a message below.
- **Message box:** one rounded box that holds the text and a round send button. It grows with the text.

### Navigation
- **Queue tabs:** pills on the oxblood bar. The pink fill slides to the open queue. On small screens they scroll sideways and fade at the edges.
- **Queue list:** the white fill slides to the open request. Rows slide when the order changes.

### Receipt
- **Content:** the amount, what it's for, then lines from the order between dashed rules.
- **Printing:** the slip slides out from under the slot in 0.9 seconds. The slot stays in front. A customer's slip has no slot; it slides out from a hidden edge, only when it's new or its outcome changes.
- **Stamp:** tilted and outlined, in leaf green or crimson. Screen readers get the same status as text.

**The Stamp Rule.** A stamp only appears for a result the server has confirmed, never for a click still on its way.

### Icons and loaders
Phosphor icons, listed in [`icons.ts`](src/components/icons.ts). Loaders come from `generative-loaders`.

### Reduced motion
For people who ask for it, slips, rows and tabs change place at once. CSS animations and transitions finish immediately. Some short fades stay.

## Do's and Don'ts

### Do:
- **Do** use the shared receipt for refunds and cancellations, on both sides.
- **Do** put an icon and words with every status colour.
- **Do** hold the space for anything that animates in above an Approve button.
- **Do** give every movement a reduced-motion version.

### Don't:
- **Don't** stamp a receipt before the server confirms the result.
- **Don't** use tomato for errors or warnings.
- **Don't** set ordinary text in mono.
- **Don't** put long text between one action and the next.

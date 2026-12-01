// Newsletter-style email shell (D85). Email HTML is its own dialect: tables for layout, inline
// styles only (Gmail strips <style> in many contexts), no web-font dependency, ~600px wide and
// fluid below that. Colours are the Little Lamb paper palette from DESIGN_SYSTEM.md, chosen for
// AA contrast on the paper background.

export const C = {
  paper: '#FAF6F0',
  card: '#FFFFFF',
  sand: '#F1E6D4',
  noteSage: '#E3EFE5',
  ink: '#2C2416',
  sageInk: '#4A7556',
  terraInk: '#A9573A',
  muted: '#5C5145', // still AA on paper; used only for small labels
} as const

const FONT = `'DM Sans','Helvetica Neue',Helvetica,Arial,sans-serif`
const MONO = `'DM Mono',Menlo,Consolas,monospace`

/** Minimal, safe HTML escape for interpolated user-controlled strings. */
export function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Escape a URL for an href attribute (we build these ourselves; this only guards & and "). */
function attr(url: string): string {
  return url.replace(/&/g, '&amp;').replace(/"/g, '%22')
}

export interface TicketRow {
  label: string
  value: string
  sub?: string
}

/** The booking "ticket": label/value rows on a soft sage card. Values are escaped here. */
export function ticket(rows: TicketRow[]): string {
  const body = rows
    .map(
      (r, i) =>
        `<tr><td style="padding:${i === 0 ? '0' : '14px'} 0 0 0">` +
        `<div style="font-family:${MONO};font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:${C.sageInk}">${esc(r.label)}</div>` +
        `<div style="font-family:${FONT};font-size:17px;line-height:24px;font-weight:600;color:${C.ink}">${esc(r.value)}` +
        (r.sub ? ` <span style="font-weight:400;color:${C.muted}">· ${esc(r.sub)}</span>` : '') +
        `</div></td></tr>`,
    )
    .join('')
  return (
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ` +
    `style="background:${C.noteSage};border-radius:16px">` +
    `<tr><td style="padding:22px 24px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${body}</table>` +
    `</td></tr></table>`
  )
}

export interface CalendarButtons {
  google: string
  outlook: string
  /** Hosted .ics (Apple Calendar & anything else). Absent → point at the attachment instead. */
  apple?: string
}

function button(label: string, href: string, primary: boolean): string {
  const bg = primary ? C.terraInk : C.card
  const fg = primary ? '#FFFFFF' : C.ink
  const border = primary ? C.terraInk : C.ink
  return (
    `<td style="padding:3px">` +
    `<a href="${attr(href)}" target="_blank" ` +
    `style="display:inline-block;padding:10px 14px;border-radius:999px;border:1.5px solid ${border};white-space:nowrap;` +
    `background:${bg};color:${fg};font-family:${FONT};font-size:14px;font-weight:600;text-decoration:none">` +
    `${esc(label)}</a></td>`
  )
}

/** "Add to your calendar" row: Google (primary) · Outlook · Apple / other. */
export function calendarButtons(links: CalendarButtons): string {
  const cells = [
    button('Google', links.google, true),
    button('Outlook', links.outlook, false),
    links.apple ? button('Apple / other', links.apple, false) : '',
  ].join('')
  const hint = links.apple
    ? ''
    : `<p style="margin:8px 0 0;font-family:${FONT};font-size:13px;color:${C.muted}">` +
      `Using Apple Calendar? Open the attached invite.</p>`
  return (
    `<p style="margin:0 0 6px;font-family:${MONO};font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:${C.sageInk}">Add to your calendar</p>` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-left:-3px"><tr>${cells}</tr></table>` +
    hint
  )
}

export interface ShellInput {
  /** Inbox preview line (hidden in the body). */
  preheader: string
  headline: string
  lede: string
  /** Pre-built, already-escaped HTML blocks placed between lede and footer. */
  blocks: string[]
  /** Optional closing line ("What's next"). Escaped here. */
  closing?: string
  footerLink?: { label: string; href: string }
}

/** The full newsletter shell. headline/lede/closing are escaped; blocks are trusted HTML. */
export function shell(i: ShellInput): string {
  const blocks = i.blocks.map((b) => `<tr><td style="padding:0 32px 24px">${b}</td></tr>`).join('')
  return (
    `<!doctype html><html><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light"><title>${esc(i.headline)}</title></head>` +
    `<body style="margin:0;padding:0;background:${C.paper}">` +
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(i.preheader)}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.paper}">` +
    `<tr><td align="center" style="padding:24px 12px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ` +
    `style="max-width:600px;background:${C.card};border-radius:20px;border:1px solid ${C.sand}">` +
    // masthead
    `<tr><td style="padding:22px 32px;border-bottom:1px solid ${C.sand}">` +
    `<span style="font-family:${FONT};font-size:15px;font-weight:700;color:${C.sageInk};letter-spacing:.2px">` +
    `Little Lamb <span style="font-weight:400">Nannies</span></span></td></tr>` +
    // headline + lede
    `<tr><td style="padding:28px 32px 8px">` +
    `<h1 style="margin:0;font-family:${FONT};font-size:26px;line-height:32px;font-weight:700;color:${C.ink}">${esc(i.headline)}</h1>` +
    `</td></tr>` +
    `<tr><td style="padding:0 32px 24px">` +
    `<p style="margin:0;font-family:${FONT};font-size:16px;line-height:24px;color:${C.ink}">${esc(i.lede)}</p>` +
    `</td></tr>` +
    blocks +
    (i.closing
      ? `<tr><td style="padding:0 32px 28px"><p style="margin:0;font-family:${FONT};font-size:15px;line-height:22px;color:${C.ink}">${esc(i.closing)}</p></td></tr>`
      : '') +
    // footer
    `<tr><td style="padding:18px 32px 22px;border-top:1px solid ${C.sand}">` +
    (i.footerLink
      ? `<p style="margin:0 0 6px;font-family:${FONT};font-size:14px"><a href="${attr(i.footerLink.href)}" ` +
        `style="color:${C.sageInk};font-weight:600;text-decoration:underline">${esc(i.footerLink.label)}</a></p>`
      : '') +
    `<p style="margin:0;font-family:${FONT};font-size:12px;color:${C.muted}">Little Lamb Nannies · Santa Barbara, CA</p>` +
    `</td></tr>` +
    `</table></td></tr></table></body></html>`
  )
}

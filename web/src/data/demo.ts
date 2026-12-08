/**
 * The sample resident and the sample call. The resident, her code word and her
 * words on the call are made up. Every fact the line says comes from the council's
 * record for Roscommon County Council application 2660613.
 */

export const RESIDENT = {
  label: 'Sample resident',
  area: 'near Knockcroghery, Co. Roscommon',
  /** Map point rounded to about 100 m at sign-up. */
  home: [-8.152, 53.584] as [number, number],
  codeWord: 'heron',
  phoneMasked: '+353 87 ••• ••17',
  everythingWithinKm: 0.5,
  bigWithinKm: 5,
  callHours: 'Weekday evenings, 18:00 to 20:00',
}

/** The demo application, by council and number (OBJECTIDs change when the register is reloaded). */
export const DEMO_AUTHORITY = 'Roscommon County Council'
export const DEMO_REF = '2660613'

/** Texts come from the line's own number, which the resident saved as a contact at sign-up. */
export const SMS_SENDER = 'PlanningNotice'

export type CallEvent =
  | { kind: 'status'; status: 'ringing' | 'connected' | 'ended'; at: number; note?: string }
  | { kind: 'say'; who: 'agent' | 'resident'; text: string; at: number; codeWord?: boolean }
  | { kind: 'tool'; name: string; summary: string; at: number; focus?: 'home' | 'route' | 'app' }
  | { kind: 'fact'; label: string; value: string; source: string; at: number }
  | { kind: 'interrupt'; text: string; at: number }
  | { kind: 'sms'; at: number }
  | { kind: 'schedule'; text: string; at: number }

/** `at` is seconds into the call, for the call clock. */
export const CALL: CallEvent[] = [
  { kind: 'status', status: 'ringing', at: 0, note: 'Rings from the one number she saved at sign-up' },
  { kind: 'tool', name: 'find_nearby', summary: 'New on the register: Roscommon 2660613, lodged 25 Nov 2026, 1.1 km from her map point. Wind turbines are on her 5 km list.', at: 0, focus: 'route' },
  { kind: 'status', status: 'connected', at: 4 },
  {
    kind: 'say',
    who: 'agent',
    text: "Hello, it's PlanningNotice, the planning line you signed up to. Your code word is heron. Have you a minute about a new application near you?",
    at: 5,
    codeWord: true,
  },
  { kind: 'say', who: 'resident', text: 'Go on.', at: 13 },
  { kind: 'tool', name: 'read_application', summary: 'Reads the council description of 2660613 and the distance from her home.', at: 14, focus: 'app' },
  {
    kind: 'say',
    who: 'agent',
    text: "It's for one wind turbine at Lissanisky, about a kilometre from you. It would stand 169 metres to the tip of the blade. It changes a wind development that already has permission, with a new grid connection and a new entrance off the road.",
    at: 15,
  },
  { kind: 'fact', label: 'Tip height', value: '168.9 m', source: 'DevelopmentDescription', at: 18 },
  { kind: 'fact', label: 'Turbine', value: 'One Enercon E138, 4.5 MW', source: 'DevelopmentDescription', at: 19 },
  { kind: 'fact', label: 'Amends', value: 'Permission 2360142, ACP PL20.319800', source: 'DevelopmentDescription', at: 21 },
  { kind: 'say', who: 'resident', text: 'Will they be digging up our road?', at: 29 },
  {
    kind: 'say',
    who: 'agent',
    text: 'The plans show about a kilometre of underground cable laid in the L7135 road, and about 500 metres of overhead line across private land.',
    at: 31,
  },
  { kind: 'fact', label: 'Cable in the road', value: 'c. 985 m underground, in the L7135', source: 'DevelopmentDescription', at: 33 },
  { kind: 'fact', label: 'Overhead line', value: 'c. 507 m, 20 kV, across private land', source: 'DevelopmentDescription', at: 34 },
  { kind: 'interrupt', text: 'She cuts in mid-sentence. The line stops speaking at once and listens.', at: 38 },
  { kind: 'say', who: 'resident', text: "Sorry, I'm not against wind. It's the noise at night I'm worried about. And the lorries.", at: 38 },
  {
    kind: 'say',
    who: 'agent',
    text: "So you support wind power, and you're concerned about night-time noise and construction traffic. I'll write that up in your words and text it to you. You send it yourself to the council, and the twenty-euro fee is paid there. I will never ask you for a payment or bank details.",
    at: 44,
  },
  { kind: 'sms', at: 58 },
  {
    kind: 'say',
    who: 'agent',
    text: "One more thing. The council is still checking the application is complete, so I'll ring you once its record shows the closing date for submissions.",
    at: 60,
  },
  { kind: 'say', who: 'resident', text: 'Grand, thanks.', at: 68 },
  { kind: 'status', status: 'ended', at: 70 },
  { kind: 'schedule', text: 'Watching 2660613. Rings her the day a closing date appears on the record, and again a week before it.', at: 70 },
]

export const DRAFT_SMS = `Draft submission on planning application 2660613, Roscommon County Council.

I support wind energy. My concerns are noise from the turbine at night and construction traffic on our local roads, including the cable works in the L7135.

I ask the council to set conditions on night-time noise and on construction traffic routes and hours.

Send this yourself to Roscommon County Council's planning office. The fee is €20, paid to the council. PlanningNotice never asks for money.`

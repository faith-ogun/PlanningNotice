import { Ban, Bot, KeyRound, Link2Off, Phone, PhoneIncoming, Scale, UserRoundX, Users, type LucideIcon } from 'lucide-react'

/** The nine rules that let a resident trust a call. Each one is enforced in code, not left to the model. */
export const TRUST_RULES: [LucideIcon, string, string][] = [
  [PhoneIncoming, 'Nobody is rung who did not ask', 'You sign up yourself, by ringing the number or on the web page. Twilio Verify texts a code to prove the phone is yours.'],
  [KeyRound, 'Your code word opens every call', 'You choose it at sign-up. If a call does not say it in the first sentence, hang up.'],
  [Phone, 'One number, always', 'Save it as a contact at sign-up. PlanningNotice never rings from any other number, and you can ring it back to check.'],
  [Ban, 'Never money, never personal details', 'No payments, card or bank details, PPS number or passwords, ever. You pay the €20 fee yourself, to the council.'],
  [Link2Off, 'Texts carry no links', 'Your draft, the reference number and the council name, from a sender name registered with ComReg. Unregistered names now show as "Likely Scam".'],
  [Bot, 'It says what it is', 'An independent automated service reading the public planning register, not the council. It names the record behind every fact.'],
  [Scale, 'It explains; it never argues', 'It does not tell you what to think of a proposal. Your view is written in your words.'],
  [Users, 'Councillors see groups, never people', 'Views appear on their map only in groups of five or more people, and only from people who agreed.'],
  [UserRoundX, 'Applicants stay anonymous', 'The register names who applied. PlanningNotice describes the building and never downloads the person.'],
]

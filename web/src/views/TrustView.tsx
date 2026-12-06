import { Ban, Bot, KeyRound, Link2Off, Phone, PhoneIncoming, Scale, UserRoundX, Users, type LucideIcon } from 'lucide-react'

const RULES: [LucideIcon, string, string][] = [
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

export function TrustView() {
  return (
    <div className="scroll-thin h-full overflow-y-auto">
      <div className="mx-auto max-w-[1280px] px-8 py-7">
        <div className="kicker">Is the call real?</div>
        <h1 className="mt-1 text-[2.1rem] font-black leading-tight tracking-tight">How a resident knows it is PlanningNotice</h1>
        <p className="mt-1 max-w-5xl text-lg text-slate">
          People hang up on unknown numbers, and scammers copy official-sounding calls. These nine rules are written into the code, so the line cannot break them
          even when a caller pushes.
        </p>
        <div className="mt-6 grid grid-cols-3 gap-4">
          {RULES.map(([Icon, title, body], i) => (
            <div key={title} className="pn-rise rounded-2xl border border-hair bg-panel p-5 shadow-[var(--shadow-panel)]" style={{ animationDelay: `${i * 40}ms` }}>
              <span className="grid size-11 place-items-center rounded-xl bg-forest-soft text-forest">
                <Icon className="size-5" />
              </span>
              <h2 className="mt-3 text-lg font-bold leading-tight">{title}</h2>
              <p className="mt-1 leading-relaxed text-slate">{body}</p>
            </div>
          ))}
        </div>
        <div className="mt-5 rounded-2xl border border-amber/40 bg-amber-soft px-5 py-4 text-lg text-amber-ink">
          <b>If a call feels wrong:</b> hang up and ring the number you saved at sign-up. PlanningNotice answers only there, and it can tell you whether it rang
          you and why. A call that does not open with your code word did not come from PlanningNotice.
        </div>
      </div>
    </div>
  )
}

import { Ban, Clock, PhoneCall, Globe, KeyRound, LifeBuoy, MapPin, MessageSquareText, Phone, RefreshCw, Server, SlidersHorizontal, UserRoundX, Users } from 'lucide-react'
import { REPO } from './SiteChrome'
import { DocPage, Todo, useTop, type DocSection } from './DocPage'

const UPDATED = '30 December 2026'

const KEEPS: [typeof Phone, string, string][] = [
  [Phone, 'Your phone number', 'To ring you, and to send you your draft.'],
  [KeyRound, 'Your code word', 'To open every call, so you know it is PlanningNotice.'],
  [MapPin, 'A map point, rounded to about 100 metres', 'To find applications near you. Never your address.'],
  [SlidersHorizontal, 'Your choices', 'The hours you can be rung, and what you want to hear about.'],
]

const SECTIONS: DocSection[] = [
  {
    id: 'today',
    icon: Globe,
    title: 'This website, today',
    body: (
      <>
        <p>
          This website has no sign-in, no cookies and no analytics, and it stores nothing about you. The sign-up screens show how sign-up will work; they save
          nothing.
        </p>
        <p>
          The map on the home page counts applications in your own browser. Where you point on it is never sent anywhere.
        </p>
        <p>
          To show the pages, your browser fetches them from Firebase Hosting (Google), the fonts from Google Fonts and the map tiles from OpenFreeMap. Like any
          website, those services see your browser's IP address when it asks for a file.
        </p>
      </>
    ),
  },
  {
    id: 'test-call',
    icon: PhoneCall,
    title: 'If you take a test call',
    body: (
      <>
        <p>
          On <a href="#/judge">Try the call</a>, the number you type is used to ring you once. PlanningNotice does not store it. Twilio, which places the call,
          keeps its own record that the call was made.
        </p>
        <p>
          Twilio turns what you say into text, and Google's Gemini writes some of the answers and the letter. The words shown on the page are held in memory
          for up to 30 minutes and are not written to a file. The call is not recorded.
        </p>
      </>
    ),
  },
  {
    id: 'keeps',
    icon: KeyRound,
    title: 'What PlanningNotice keeps about you',
    body: (
      <>
        <p>When you sign up for calls, PlanningNotice keeps four things, and nothing else about you:</p>
        <ul className="grid-cols-1 mt-3 grid gap-2 sm:grid-cols-2">
          {KEEPS.map(([Icon, title, body]) => (
            <li key={title} className="flex gap-3 rounded-xl bg-paper p-3.5 ring-1 ring-hair">
              <Icon className="mt-0.5 size-5 shrink-0 text-forest" />
              <span>
                <b className="text-ink">{title}.</b> {body}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3">
          A code sent to your phone at sign-up shows the number is yours. PlanningNotice does not need your name, your address or your email.
        </p>
      </>
    ),
  },
  {
    id: 'calls',
    icon: MessageSquareText,
    title: 'What you say on a call',
    body: (
      <>
        <p>What you say on a call is used to write your draft submission, in your words, and the draft is sent to your phone.</p>
        <p>
          <Todo>whether call recordings or transcripts are kept, and for how long</Todo>
        </p>
      </>
    ),
  },
  {
    id: 'councillors',
    icon: Users,
    title: 'Your view on the councillors’ map',
    body: (
      <p>
        Only if you agree, your view on an application is counted on a map for councillors. Views appear there only in groups of five or more people, never
        with a name, a number or a map point.
      </p>
    ),
  },
  {
    id: 'applicants',
    icon: UserRoundX,
    title: 'People who apply for planning',
    body: (
      <p>
        The national register publishes the name and address of whoever applied. PlanningNotice never downloads them and never says them: a call is about what
        is planned, never who planned it.
      </p>
    ),
  },
  {
    id: 'never',
    icon: Ban,
    title: 'What it never asks for',
    body: <p>PlanningNotice never asks for a payment, card or bank details, your PPS number or a password. Its messages carry no links.</p>,
  },
  {
    id: 'who-handles',
    icon: Server,
    title: 'Who handles your details',
    body: (
      <>
        <p>
          <b className="text-ink">Twilio</b> places the calls, sends the messages and sends the sign-up code.
        </p>
        <p>
          A <b className="text-ink">language model</b> turns the facts into spoken sentences and writes up your draft. <Todo>which provider, and what it keeps</Todo>
        </p>
        <p>
          The <b className="text-ink">call server</b> holds the four things above. <Todo>where it is hosted, and in which country your details are stored</Todo>
        </p>
      </>
    ),
  },
  {
    id: 'how-long',
    icon: Clock,
    title: 'How long your details are kept',
    body: (
      <p>
        <Todo>how long details are kept after a resident stops the calls, and after the hackathon</Todo>
      </p>
    ),
  },
  {
    id: 'your-choices',
    icon: RefreshCw,
    title: 'Your choices',
    body: (
      <p>
        You can stop the calls at any time, ask what PlanningNotice holds about you, and ask for it to be deleted. <Todo>how to make each request</Todo>
      </p>
    ),
  },
  {
    id: 'contact',
    icon: LifeBuoy,
    title: 'Who is responsible',
    body: (
      <>
        <p>
          PlanningNotice is run by Faith Ogundimu. For questions about the project, open an issue on <a href={`${REPO}/issues`}>GitHub</a>; do not put personal
          details in an issue, because issues are public.
        </p>
        <p>
          <Todo>a contact email address for privacy requests</Todo>
        </p>
        <p>When this page changes, the date at the top changes with it.</p>
      </>
    ),
  },
]

export function Privacy() {
  useTop('Privacy')
  return (
    <DocPage
      page="privacy"
      kicker="Privacy"
      title={
        <>
          Four things about you, <span className="text-forest">and nothing more.</span>
        </>
      }
      intro="PlanningNotice keeps only what it needs to ring you about planning near your home: your phone number, a code word, a map point rounded to about 100 metres, and your choices. This page says what each is for, who handles it, and what is never collected."
      updated={UPDATED}
      sections={SECTIONS}
    />
  )
}

import { Ban, BookOpenCheck, CalendarClock, Code2, FileText, Info, Landmark, LifeBuoy, PhoneIncoming, RefreshCw, Wallet } from 'lucide-react'
import { REPO } from './SiteChrome'
import { DocPage, Todo, useTop, type DocSection } from './DocPage'

const UPDATED = '8 December 2026'

const SECTIONS: DocSection[] = [
  {
    id: 'what',
    icon: Info,
    title: 'What PlanningNotice is',
    body: (
      <>
        <p>
          PlanningNotice is an automated phone line. When a planning application is lodged near your home, it rings you, explains what is planned in plain
          words from Ireland's national planning register, and sends you a draft submission that you can send to the council yourself.
        </p>
        <p>
          Faith Ogundimu built it for the Twilio Voice AI Hackathon, which closes in January 2027. Today this website shows the live map, the register, the
          sign-up screens and a sample call played back line by line. The phone calls are being built.
        </p>
      </>
    ),
  },
  {
    id: 'not-council',
    icon: Landmark,
    title: 'It is not the council',
    body: (
      <>
        <p>
          PlanningNotice is an independent service. It is not part of any council, An Coimisiún Pleanála or the Department of Housing, Local Government and
          Heritage, and it does not speak for them.
        </p>
        <p>
          The council decides every planning application. Its own record of an application, on its planning website, is the one that counts.
        </p>
      </>
    ),
  },
  {
    id: 'signing-up',
    icon: PhoneIncoming,
    title: 'Signing up, and stopping',
    body: (
      <>
        <p>
          PlanningNotice only rings people who signed up themselves. At sign-up, a code is sent to your phone to show the number is yours, and you choose a code
          word. Every call opens with that code word.
        </p>
        <p>
          You can stop the calls at any time. <Todo>how a resident stops the calls, and how quickly the line stops</Todo>
        </p>
      </>
    ),
  },
  {
    id: 'information',
    icon: BookOpenCheck,
    title: 'The information can be late or wrong',
    body: (
      <>
        <p>
          Everything PlanningNotice says comes from the national planning register, as councils publish to it. Some councils publish weeks late, and a record
          can change after a call. The <a href="#/technology">Technology page</a> shows how up to date each council is.
        </p>
        <p>
          Closing dates come only from the council's record. Before you rely on a date, check the application on the council's own planning website.
        </p>
      </>
    ),
  },
  {
    id: 'draft',
    icon: FileText,
    title: 'Your draft and your submission',
    body: (
      <>
        <p>
          The draft is written from what you say on the call, in your words. It is yours: read it, change anything, and decide whether to send it. You send it
          to the council yourself; PlanningNotice never sends anything to a council for you.
        </p>
        <p>
          PlanningNotice explains what is planned. It does not tell you what to think of a proposal, and it does not give legal or planning advice.
        </p>
      </>
    ),
  },
  {
    id: 'money',
    icon: Wallet,
    title: 'Money',
    body: (
      <>
        <p>PlanningNotice does not charge for anything.</p>
        <p>
          A council charges a fee of €20 for a submission on a planning application. You pay it to the council, on the council's own site. PlanningNotice never
          takes a payment.
        </p>
      </>
    ),
  },
  {
    id: 'never',
    icon: Ban,
    title: 'What it never asks for',
    body: (
      <>
        <p>
          PlanningNotice never asks for a payment, card or bank details, your PPS number or a password, on a call or in a message. Its messages carry no links.
        </p>
        <p>
          A call that does not open with your code word did not come from PlanningNotice. Hang up, and ring the number you saved at sign-up. The{' '}
          <a href="#/security">Security page</a> sets out all nine rules.
        </p>
      </>
    ),
  },
  {
    id: 'how-long',
    icon: CalendarClock,
    title: 'How long it runs',
    body: (
      <>
        <p>PlanningNotice is a hackathon entry. It stays online, free, until judging ends on 16 February 2027.</p>
        <p>
          <Todo>whether the service continues after February 2027</Todo>
        </p>
      </>
    ),
  },
  {
    id: 'code-data',
    icon: Code2,
    title: 'The code and the data',
    body: (
      <>
        <p>
          The code is open source under the <a href={`${REPO}/blob/main/LICENSE`}>Apache-2.0 licence</a>, on <a href={REPO}>GitHub</a>.
        </p>
        <p>
          The planning data is National Planning Applications, published on data.gov.ie by the Department of Housing, Local Government and Heritage under CC
          BY 4.0. Map data is © OpenStreetMap contributors, under the Open Database Licence, and the map tiles come from OpenFreeMap.
        </p>
      </>
    ),
  },
  {
    id: 'changes',
    icon: RefreshCw,
    title: 'Changes to these terms',
    body: <p>When these terms change, the date at the top of this page changes with them.</p>,
  },
  {
    id: 'contact',
    icon: LifeBuoy,
    title: 'Contact',
    body: (
      <>
        <p>
          PlanningNotice is run by Faith Ogundimu. For questions about the project, open an issue on <a href={`${REPO}/issues`}>GitHub</a>.
        </p>
        <p>
          <Todo>a contact email address for residents</Todo>
        </p>
      </>
    ),
  },
]

export function Terms() {
  useTop('Terms')
  return (
    <DocPage
      page="terms"
      kicker="Terms"
      title={
        <>
          What PlanningNotice does, <span className="text-forest">in plain words.</span>
        </>
      }
      intro="These are the terms for using PlanningNotice and this website. They describe what the service does, what it never does, and what stays your decision."
      updated={UPDATED}
      sections={SECTIONS}
    />
  )
}

function ContentPage({ title, intro, children }) {
  return (
    <article className="p-4 sm:p-6 lg:p-8">
      <header className="mb-8 max-w-3xl">
        <p className="text-sm font-medium text-emerald-600">Health Help</p>
        <h1 className="mt-1 text-3xl font-bold text-slate-900">{title}</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">{intro}</p>
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Demo draft: review and complete this information for your organization
          and deployment before production use.
        </p>
      </header>
      <div className="max-w-3xl space-y-6 text-sm leading-6 text-slate-700">
        {children}
      </div>
    </article>
  );
}

function Section({ title, children }) {
  return (
    <section>
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      <div className="mt-2 space-y-3">{children}</div>
    </section>
  );
}

export function PrivacyPolicy() {
  return (
    <ContentPage
      title="Privacy Policy"
      intro="This draft describes the data practices documented in the Health Help demonstration application."
    >
      <Section title="Demo data">
        <p>
          Stock, consumption, patient footfall, batch, and forecast values in
          the seeded demo are simulated. Facility names and locations come from
          public facility-reference data. The public map displays facility
          locations and a coarse risk label; it does not return detailed stock
          records.
        </p>
        <p>
          Do not enter real patient names, contact details, health records, or
          other sensitive personal information into this demo.
        </p>
      </Section>
      <Section title="Account and session data">
        <p>
          Protected features use account details such as username, facility ID,
          and role. Passwords are stored as hashes. The browser stores an
          authentication token for the signed-in session, while the server
          stores a token hash and session expiry.
        </p>
      </Section>
      <Section title="AI and third-party services">
        <p>
          When GroqCloud explanations or translations are enabled, the
          requested operational facts or alert text are sent to GroqCloud to
          generate the response. Do not include patient-identifying
          information in those requests. The application uses
          OpenStreetMap-provided tiles on the map; requests to that service are
          subject to its own terms and privacy practices.
        </p>
      </Section>
      <Section title="Deployment-specific practices">
        <p>
          Hosting location, retention periods, data-controller details, and
          applicable privacy rights depend on the organization operating a
          deployment and are not specified by this demo. Those details must be
          completed before production use. No privacy contact details have
          been provided yet; see Contact Us.
        </p>
      </Section>
    </ContentPage>
  );
}

export function TermsOfUse() {
  return (
    <ContentPage
      title="Terms of Use"
      intro="These draft terms describe intended use of the Health Help demonstration application."
    >
      <Section title="Demonstration and informational use">
        <p>
          This application is a demonstration of medicine-supply monitoring
          and planning workflows. Its seeded stock, consumption, demand,
          patient-footfall, and risk values are simulated and may not reflect
          current conditions at any facility.
        </p>
        <p>
          The application is not a medical device and does not provide clinical
          advice. Do not use its outputs as the sole basis for patient care,
          medicine allocation, procurement, or other operational decisions.
          Verify information with authorized sources and qualified personnel.
        </p>
      </Section>
      <Section title="Access and acceptable use">
        <p>
          The facility map is public. Other operational features are intended
          only for users authorized by their organization. Keep account
          credentials private and do not attempt to access data or functions
          without authorization.
        </p>
        <p>
          Do not upload patient-identifying or other sensitive personal
          information to this demo. Use of external services, including
          GroqCloud and OpenStreetMap, is also subject to their respective
          terms.
        </p>
      </Section>
      <Section title="Availability and review">
        <p>
          Features, data, and availability may change during development. These
          draft terms do not identify an operator, governing law, or formal
          support channel; the responsible organization should complete and
          review them before production deployment.
        </p>
      </Section>
    </ContentPage>
  );
}

export function ContactUs() {
  return (
    <ContentPage
      title="Contact Us"
      intro="We do not yet have public contact details for this demo."
    >
      <Section title="Getting help">
        <p>
          For account or access issues, contact the administrator in your
          organization who issued your account. No public email address,
          telephone number, or contact form has been configured.
        </p>
        <p>
          Please do not send patient information or other sensitive health
          information through this site.
        </p>
      </Section>
    </ContentPage>
  );
}

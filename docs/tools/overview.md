# Interactive tools

Several guides teach concepts you can also run: an authorization flow you can sign in with, keys you can generate, questions you can answer. Those experiences are encapsulated as reusable React components that live both here in the Tools topic — discovered through the Tools sidebar that the top-navigation **Tools** item opens — and embedded in the guide sections where they are contextually useful. One implementation serves both surfaces; there is no separate demo fork.

*Audience: readers who learn by running the flow. Assumes: nothing — each tool article links the guide that explains its protocol or algorithm choices.*

Test yourself: [take a quiz on this guide](/quiz?guide=tools/overview).

## Browser login[​](#browser-login "Direct link to Browser login")

Run the browser-only public-client sign-in flow — OpenID Connect (OIDC) authorization code with PKCE (Proof Key for Code Exchange), or OAuth 2.0 only — against an authorization server you configure: discovery, redirect sign-in at the provider, direct token exchange, ID-token validation, UserInfo, and sign-out, entirely from this tab. Start with [Browser login](/docs/tools/browser-login.md); the same pattern is taught in [OpenID Connect](/docs/identity-protocols/openid-connect.md) and [authentication flow patterns](/docs/authentication/flow-patterns.md).

## Encryption key generator[​](#encryption-key-generator "Direct link to Encryption key generator")

Generate example signature, key-agreement, public-key encryption, and symmetric keys with the Web Crypto API in this tab. Nothing is sent to a server or stored by the site, and private-key export is off unless you explicitly enable it. Start with [Encryption key generator](/docs/tools/key-generator.md); the same component is embedded in [Choosing cryptographic algorithms](/docs/cryptography/algorithms.md), next to the selection criteria.

## Quiz[​](#quiz "Direct link to Quiz")

Generate self-test questions from the guides by topic, guide, count, and difficulty — Study mode with immediate feedback, or optionally timed Exam mode — with progress stored only in your browser. The quiz runs as a standalone page at [/quiz](/quiz) and is linked from the top navigation and from every guide’s “Test yourself” line; it is catalogued here because it is the third interactive tool built from the same guides.

## Custody rules shared by all tools[​](#custody-rules-shared-by-all-tools "Direct link to Custody rules shared by all tools")

* **Local execution.** Tools run in your browser tab. Generated keys and tokens are never sent anywhere except endpoints you explicitly configure (the browser login tool talks only to your chosen authorization server).
* **Memory over storage.** Anything secret exists in page memory only, or in tab-scoped `sessionStorage` for the duration of one redirect round-trip. Closing the tab destroys it; nothing is written to permanent site storage.
* **Demonstration boundaries are stated per tool.** A generated key is not production key custody, and a token this site’s page obtained is not a session this site issued. Each tool article states its limits next to the tool, not in fine print elsewhere.

## Next[​](#next "Direct link to Next")

* [Browser login](/docs/tools/browser-login.md) — try the sign-in flow.
* [Encryption key generator](/docs/tools/key-generator.md) — generate example keys.

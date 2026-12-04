// Hosted entry point: mcp.modern-web-starter.com. NOT BUILT YET.
//
// The plan, so the move from the npm package stays small:
//
// 1. Serve the same core over Streamable HTTP in stateless mode:
//      createServer({ fileAccess: false })   // no create_project when hosted
//    with StreamableHTTPServerTransport from
//    '@modelcontextprotocol/sdk/server/streamableHttp.js' and
//    sessionIdGenerator: undefined (each request stands alone; no sessions).
//
// 2. Run it as a Netlify Function in a new Netlify site, with data/ bundled
//    alongside (netlify.toml: [functions] included_files = ["data/**"]).
//    Create a fresh server and transport per request.
//
// 3. Point mcp.modern-web-starter.com at that site, the same way as the
//    existing docs. subdomain.
//
// 4. Add basic rate limiting before announcing it: everything is public and
//    read-only, so no sign-in, but a misbehaving client shouldn't be able to
//    run up Netlify usage.
//
// Readers would then connect by URL, for example:
//    claude mcp add --transport http modern-web-starter https://mcp.modern-web-starter.com/mcp

export {};

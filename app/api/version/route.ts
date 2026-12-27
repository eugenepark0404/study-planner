/** Which build is live, so open pages notice a new one. */
export const GET = () => Response.json({ build: process.env.BUILD });

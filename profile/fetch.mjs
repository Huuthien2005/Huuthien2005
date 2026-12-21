import { mkdir, readFile, writeFile } from 'node:fs/promises';

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('No GITHUB_TOKEN set, so nothing was fetched. Cards will use sample data.');
  process.exit(0);
}
const config = JSON.parse(await readFile('profile/config.json', 'utf8'));
const login = process.env.GITHUB_REPOSITORY_OWNER || config.username;
if (!login) throw new Error('Set "username" in profile/config.json.');

async function gql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error(`GitHub API ${res.status}: ${JSON.stringify(body.errors ?? body)}`);
  if (!body.data.user) throw new Error(`No GitHub user called "${login}".`);
  return body.data.user;
}

const user = await gql(`query($login: String!) { user(login: $login) {
  followers { totalCount } pullRequests { totalCount } issues { totalCount }
  contributionsCollection {
    contributionYears
    contributionCalendar { weeks { contributionDays { date contributionCount contributionLevel } } }
  } } }`, { login });

// The API reports commits for at most one year at a time.
const years = user.contributionsCollection.contributionYears;
const byYear = years.length ? await gql(`query($login: String!) { user(login: $login) { ${years.map(y =>
  `y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${y}-12-31T23:59:59Z") { totalCommitContributions }`).join(' ')} } }`, { login }) : {};

const repos = [];
for (let after = null, more = true; more;) {
  const { repositories: page } = await gql(`query($login: String!, $after: String) { user(login: $login) {
    repositories(first: 100, after: $after, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
      pageInfo { hasNextPage endCursor }
      nodes { stargazerCount languages(first: 50) { edges { size node { name } } } }
    } } }`, { login, after });
  repos.push(...page.nodes);
  ({ hasNextPage: more, endCursor: after } = page.pageInfo);
}

const languages = {};
for (const r of repos) for (const { size, node } of r.languages.edges) languages[node.name] = (languages[node.name] ?? 0) + size;

const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
const data = {
  login,
  commits: Object.values(byYear).reduce((s, y) => s + y.totalCommitContributions, 0),
  pullRequests: user.pullRequests.totalCount,
  issues: user.issues.totalCount,
  stars: repos.reduce((s, r) => s + r.stargazerCount, 0),
  repos: repos.length,
  followers: user.followers.totalCount,
  languages,
  days: user.contributionsCollection.contributionCalendar.weeks.flatMap(w => w.contributionDays)
    .map(d => ({ date: d.date, count: d.contributionCount, level: levels.indexOf(d.contributionLevel) })),
};
await mkdir('profile/data', { recursive: true });
await writeFile('profile/data/github.json', JSON.stringify(data, null, 2));
console.log(`Fetched ${login}: ${data.commits} commits, ${data.repos} repos.`);

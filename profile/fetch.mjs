import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'profile', 'config.json');
const OUT_DIR = path.join(ROOT, 'profile', 'data');
const OUT_PATH = path.join(OUT_DIR, 'github.json');

const GRAPHQL_QUERY = `
query ($login: String!) {
  user(login: $login) {
    followers {
      totalCount
    }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
        }
      }
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, orderBy: { field: UPDATED_AT, direction: DESC }) {
      totalCount
      nodes {
        name
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
  }
}
`;

function computeStreaks(weeks) {
  const days = weeks.flatMap((w) => w.contributionDays || []);
  let longest = { length: 0, start: null, end: null };
  let run = { length: 0, start: null, end: null };

  for (const day of days) {
    if (day.contributionCount > 0) {
      if (run.length === 0) run.start = day.date;
      run.end = day.date;
      run.length += 1;
      if (run.length > longest.length) {
        longest = { ...run };
      }
    } else {
      run = { length: 0, start: null, end: null };
    }
  }

  // Current streak: walk backwards from the latest day (allow today to be 0 if yesterday had contributions)
  let current = { length: 0, start: null, end: null };
  let idx = days.length - 1;
  if (idx >= 0 && days[idx].contributionCount === 0) {
    idx -= 1;
  }
  while (idx >= 0 && days[idx].contributionCount > 0) {
    if (current.length === 0) current.end = days[idx].date;
    current.start = days[idx].date;
    current.length += 1;
    idx -= 1;
  }

  return { longestStreak: longest, currentStreak: current };
}

function aggregateLanguages(repoNodes) {
  const totals = new Map();
  for (const repo of repoNodes || []) {
    for (const edge of repo.languages?.edges || []) {
      const name = edge.node?.name;
      if (!name) continue;
      const prev = totals.get(name) || { name, color: edge.node?.color || '#888888', size: 0 };
      prev.size += edge.size;
      totals.set(name, prev);
    }
  }
  const sorted = [...totals.values()].sort((a, b) => b.size - a.size);
  const totalBytes = sorted.reduce((sum, item) => sum + item.size, 0) || 1;
  return sorted.map((item) => ({
    ...item,
    percent: (item.size / totalBytes) * 100,
  }));
}

async function main() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    console.log('No GITHUB_TOKEN set; skipping GitHub fetch (cards will use sample data where needed).');
    return;
  }

  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const username = config.username;
  if (!username) {
    throw new Error('Missing "username" in profile/config.json');
  }

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': `${username}-profile-cards`,
    },
    body: JSON.stringify({
      query: GRAPHQL_QUERY,
      variables: { login: username },
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GitHub GraphQL error ${response.status}: ${body}`);
  }

  const payload = await response.json();
  if (payload.errors?.length) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(payload.errors)}`);
  }

  const user = payload.data?.user;
  if (!user) {
    throw new Error(`GitHub user "${username}" not found`);
  }

  const contrib = user.contributionsCollection;
  const calendar = contrib.contributionCalendar;
  const { longestStreak, currentStreak } = computeStreaks(calendar.weeks);
  const repos = user.repositories?.nodes || [];
  const stars = repos.reduce((sum, repo) => sum + (repo.stargazerCount || 0), 0);

  const result = {
    fetchedAt: new Date().toISOString(),
    username,
    stats: {
      commits: (contrib.totalCommitContributions || 0) + (contrib.restrictedContributionsCount || 0),
      prs: contrib.totalPullRequestContributions || 0,
      issues: contrib.totalIssueContributions || 0,
      stars,
      repos: user.repositories?.totalCount || repos.length,
      followers: user.followers?.totalCount || 0,
    },
    languages: aggregateLanguages(repos),
    calendar: {
      totalContributions: calendar.totalContributions || 0,
      weeks: calendar.weeks,
      longestStreak,
      currentStreak,
    },
  };

  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.writeFile(OUT_PATH, JSON.stringify(result, null, 2), 'utf8');
  console.log(`Saved GitHub data for ${username} to ${path.relative(ROOT, OUT_PATH)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

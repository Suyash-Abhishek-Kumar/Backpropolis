// Every page of the site, with its address. The build writes one HTML file for
// each, so an address also works when it is opened directly or shared.
import { QUESTS } from '../quests/quests'

export type PageInfo = { path: string; title: string; about: string }

const SITE = 'Backpropolis'
const ABOUT = 'Build a neural network from blocks, train it, and see the numbers behind every weight.'

export const PAGES: PageInfo[] = [
  { path: '/', title: `${SITE}: see how a neural network learns`, about: ABOUT },
  { path: '/questbook', title: `Questbook · ${SITE}`, about: 'A map of short quests that teach neural networks step by step.' },
  ...QUESTS.filter((q) => q.play).map((q) => ({ path: `/questbook/${q.id}`, title: `${q.title} · ${SITE}`, about: q.summary })),
  { path: '/progress', title: `Your progress · ${SITE}`, about: 'The quests you have finished, and what each one taught.' },
  { path: '/sandbox', title: `Sandbox · ${SITE}`, about: 'Pick a network to start from, or carry on with your own.' },
  { path: '/sandbox/build', title: `Build · ${SITE}`, about: 'Wire up a neural network from blocks.' },
  { path: '/sandbox/train', title: `Train · ${SITE}`, about: 'Train your network and rewind to any step.' },
  { path: '/sandbox/code', title: `Code · ${SITE}`, about: 'Your network as a PyTorch script.' },
  { path: '/watch', title: `Watch it learn · ${SITE}`, about: 'Step through training phase by phase, with every number visible.' },
  { path: '/about', title: `How it works · ${SITE}`, about: 'How Backpropolis is built, and how its maths is checked.' },
]

export const NOT_FOUND: PageInfo = { path: '/404', title: `Page not found · ${SITE}`, about: ABOUT }

/** "/questbook/" and "/questbook" are the same page. */
export const tidy = (path: string) => path.replace(/\/+$/, '') || '/'
export const pageAt = (path: string) => PAGES.find((p) => p.path === tidy(path)) ?? NOT_FOUND

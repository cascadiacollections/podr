import { IFeed } from '../utils/AppContext';

/**
 * A community-recommended podcast from the Hacker News 2026 podcast thread.
 * Extends {@link IFeed} so any entry can be opened, favorited, or exported directly in Podr.
 */
export interface IHnCuratedPodcast extends IFeed {
  readonly id: string;
  readonly rank?: number;
  readonly artistName: string;
  readonly itunesId: string;
  readonly applePodcastsUrl: string;
  readonly category: string;
  readonly summary: string;
  readonly hnMentions: number;
  readonly hnQuote?: string;
  readonly hnQuoteAuthor?: string;
  readonly hnCommentId?: number;
}

/**
 * Curated collection metadata and ranked shows from HN thread #50876124.
 */
export interface IHnCuratedCollection {
  readonly slug: 'hn';
  readonly threadId: number;
  readonly threadTitle: string;
  readonly threadUrl: string;
  readonly threadAuthor: string;
  readonly threadDate: string;
  readonly threadPoints: number;
  readonly threadComments: number;
  readonly theme: string;
  readonly categories: readonly string[];
  readonly podcasts: readonly IHnCuratedPodcast[];
}

export const HN_CURATED_COLLECTION: IHnCuratedCollection = {
  slug: 'hn',
  threadId: 50876124,
  threadTitle: 'Ask HN: Best podcasts of 2026?',
  threadUrl: 'https://news.ycombinator.com/item?id=50876124',
  threadAuthor: 'adriancooney',
  threadDate: '2026-12-13',
  threadPoints: 479,
  threadComments: 532,
  theme:
    'Annual year-end Hacker News community roundup of the best podcasts of 2026, spanning deep-dive tech & AI, business & economics, narrative history, science & philosophy, and investigative storytelling.',
  categories: [
    'Tech & AI',
    'Business & Economics',
    'History',
    'Science & Philosophy',
    'Culture & Storytelling',
  ],
  podcasts: [
    {
      id: 'hardcore-history',
      rank: 1,
      collectionName: "Dan Carlin's Hardcore History",
      artistName: 'Dan Carlin',
      feedUrl: 'https://feeds.feedburner.com/dancarlin/history?format=xml',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/49/b7/eb/49b7eb32-8f08-6fac-aadb-2f002131fe5f/mza_15196161972010256532.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/49/b7/eb/49b7eb32-8f08-6fac-aadb-2f002131fe5f/mza_15196161972010256532.jpg/600x600bb.jpg',
      itunesId: '173001861',
      applePodcastsUrl:
        'https://podcasts.apple.com/us/podcast/dan-carlins-hardcore-history/id173001861?uo=4',
      category: 'History',
      summary:
        'Epic, deeply researched multi-hour historical narratives—especially Blueprint for Armageddon and Wrath of the Khans—that HN listeners call an unmatched storytelling benchmark.',
      hnMentions: 12,
      hnQuote: 'This is my favorite piece of media in the broadest sense of the word.',
      hnQuoteAuthor: 'rpicard',
      hnCommentId: 50884325,
    },
    {
      id: 'search-engine',
      rank: 2,
      collectionName: 'Search Engine',
      artistName: 'PJ Vogt',
      feedUrl: 'https://rss.amperwave.net/v2/feed/audacynetwork/search-engine',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/90/5b/62/905b6220-b426-6e2d-b97c-9f0a16ed31c4/mza_1372109499010593679.jpeg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/90/5b/62/905b6220-b426-6e2d-b97c-9f0a16ed31c4/mza_1372109499010593679.jpeg/600x600bb.jpg',
      itunesId: '1614253637',
      applePodcastsUrl: 'https://podcasts.apple.com/us/podcast/search-engine/id1614253637?uo=4',
      category: 'Culture & Storytelling',
      summary:
        'Refreshingly unpredictable investigative rabbit holes into modern culture, tech, and odd everyday mysteries, praised by HN listeners as a worthy spiritual successor to Reply All.',
      hnMentions: 12,
      hnQuote:
        "I find it refreshing and delightfully unpredictable. I'm always curious where the next rabbit hole is gonna lead me.",
      hnQuoteAuthor: 'vicentereig',
      hnCommentId: 50879611,
    },
    {
      id: 'acquired',
      rank: 3,
      collectionName: 'Acquired',
      artistName: 'Ben Gilbert & David Rosenthal',
      feedUrl: 'https://feeds.transistor.fm/acquired',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/a8/e1/de/a8e1deff-9f88-4e55-a541-b0dc793c0cdc/mza_11539673419613154037.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/a8/e1/de/a8e1deff-9f88-4e55-a541-b0dc793c0cdc/mza_11539673419613154037.jpg/600x600bb.jpg',
      itunesId: '1050462261',
      applePodcastsUrl: 'https://podcasts.apple.com/us/podcast/acquired/id1050462261?uo=4',
      category: 'Business & Economics',
      summary:
        "Exhaustive 4-hour deep dives into the history, strategy, and playbooks of iconic companies, beloved on HN for the hosts' infectious enthusiasm and rigor.",
      hnMentions: 11,
      hnQuote:
        'Acquired is a business and technology podcast that breaks down the history, strategy, and playbooks of major companies. It has a lot of overlap with topics in the Hacker News community and is easily one of the best.',
      hnQuoteAuthor: 'tyleo',
      hnCommentId: 50876954,
    },
    {
      id: 'mindscape',
      rank: 4,
      collectionName: "Sean Carroll's Mindscape",
      artistName: 'Sean Carroll',
      feedUrl: 'https://rss.libsyn.com/shows/604590/destinations/5264190.xml',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts125/v4/d3/22/95/d32295a0-f278-1807-9fde-5698c30aac30/mza_16649100911920251614.jpeg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts125/v4/d3/22/95/d32295a0-f278-1807-9fde-5698c30aac30/mza_16649100911920251614.jpeg/600x600bb.jpg',
      itunesId: '1406534739',
      applePodcastsUrl:
        'https://podcasts.apple.com/us/podcast/sean-carrolls-mindscape-science-society-philosophy/id1406534739?uo=4',
      category: 'Science & Philosophy',
      summary:
        'Wide-ranging conversations on physics, philosophy, and Bayesian thinking—plus beloved monthly AMA episodes—hosted by physicist Sean Carroll.',
      hnMentions: 10,
      hnQuote:
        'imo strongest on physics and philosophy episodes, with monthly hour-long Ask Me Anything episodes that make for good background listening, too.',
      hnQuoteAuthor: 'ludwigschubert',
      hnCommentId: 50876953,
    },
    {
      id: 'the-rest-is-history',
      rank: 5,
      collectionName: 'The Rest Is History',
      artistName: 'Tom Holland & Dominic Sandbrook',
      feedUrl: 'https://feeds.megaphone.fm/GLT4787413333',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/12/e4/4e/12e44e6e-f250-0621-75c4-668fda6c48a3/mza_9347628783012573828.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/12/e4/4e/12e44e6e-f250-0621-75c4-668fda6c48a3/mza_9347628783012573828.jpg/600x600bb.jpg',
      itunesId: '1537788786',
      applePodcastsUrl:
        'https://podcasts.apple.com/us/podcast/the-rest-is-history/id1537788786?uo=4',
      category: 'History',
      summary:
        "Witty, bingeable multi-part historical series led by two British historians whose chemistry turns eras like the French Revolution and Nelson's navy into pure entertainment.",
      hnMentions: 10,
      hnQuote:
        'The hosts have nice synergy and the topics are quite interesting. The multiple episode series are far better than one-offs in my opinion.',
      hnQuoteAuthor: 'quibono',
      hnCommentId: 50876918,
    },
    {
      id: 'philosophize-this',
      rank: 6,
      collectionName: 'Philosophize This!',
      artistName: 'Stephen West',
      feedUrl: 'https://feeds.megaphone.fm/QCD6036500916',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/c1/b7/51/c1b751eb-ab38-f11c-d6c1-0a9de79b7061/mza_12134548126279202007.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/c1/b7/51/c1b751eb-ab38-f11c-d6c1-0a9de79b7061/mza_12134548126279202007.jpg/600x600bb.jpg',
      itunesId: '659155419',
      applePodcastsUrl: 'https://podcasts.apple.com/us/podcast/philosophize-this/id659155419?uo=4',
      category: 'Science & Philosophy',
      summary:
        "Accessible, wit-infused chronological monologues unpacking major philosophers and their core ideas, frequently cited as HN readers' favorite gateway into philosophy.",
      hnMentions: 9,
      hnQuote:
        'Philosophize this has a great back catalog with a great and clear presentation of ideas.',
      hnQuoteAuthor: 'qwerty_clicks',
      hnCommentId: 50897837,
    },
    {
      id: 'dwarkesh-podcast',
      rank: 7,
      collectionName: 'Dwarkesh Podcast',
      artistName: 'Dwarkesh Patel',
      feedUrl: 'https://apple.dwarkesh-podcast.workers.dev/feed.rss',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/af/6f/48/af6f4828-86a2-d4c3-b998-de2af1fdc8c0/mza_949624848217027907.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/af/6f/48/af6f4828-86a2-d4c3-b998-de2af1fdc8c0/mza_949624848217027907.jpg/600x600bb.jpg',
      itunesId: '1516093381',
      applePodcastsUrl: 'https://podcasts.apple.com/us/podcast/dwarkesh-podcast/id1516093381?uo=4',
      category: 'Tech & AI',
      summary:
        'Tightly researched, no-fluff interviews with frontier AI researchers, historians, and geopolitical thinkers that HN commenters praise for cutting out podcast padding.',
      hnMentions: 8,
      hnQuote:
        'Most episodes are interesting, people aren’t doing the usual podcast runtime padding BS and I do like his style.',
      hnQuoteAuthor: 'coffeebeqn',
      hnCommentId: 50876732,
    },
    {
      id: 'money-stuff',
      rank: 8,
      collectionName: 'Money Stuff: The Podcast',
      artistName: 'Matt Levine & Katie Greifeld (Bloomberg)',
      feedUrl:
        'https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/ee4336cb-155f-4488-90e0-b1400134e40e/77e6a3a7-290d-4a82-8164-b14001353ef2/podcast.rss',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/56/af/be/56afbee7-0835-031e-6a09-82b6f0883295/mza_7872626685382669534.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/56/af/be/56afbee7-0835-031e-6a09-82b6f0883295/mza_7872626685382669534.jpg/600x600bb.jpg',
      itunesId: '1739582836',
      applePodcastsUrl:
        'https://podcasts.apple.com/us/podcast/money-stuff-the-podcast/id1739582836?uo=4',
      category: 'Business & Economics',
      summary:
        'Matt Levine brings his cult-favorite Bloomberg newsletter to audio with sharp, witty weekly breakdowns of Wall Street, corporate quirks, and financial news.',
      hnMentions: 7,
      hnQuote:
        "It's a great way to catch up on what happened this week in stuff, involving money.",
      hnQuoteAuthor: 'er4hn',
      hnCommentId: 50882499,
    },
    {
      id: 'the-rest-is-science',
      rank: 9,
      collectionName: 'The Rest Is Science',
      artistName: 'Hannah Fry & Michael Stevens',
      feedUrl: 'https://feeds.megaphone.fm/GLT6907573392',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/b5/7d/0c/b57d0c08-17e6-0ec9-484a-491f759d48b7/mza_3391787018699283273.jpeg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/b5/7d/0c/b57d0c08-17e6-0ec9-484a-491f759d48b7/mza_3391787018699283273.jpeg/600x600bb.jpg',
      itunesId: '1853007888',
      applePodcastsUrl:
        'https://podcasts.apple.com/us/podcast/the-rest-is-science/id1853007888?uo=4',
      category: 'Science & Philosophy',
      summary:
        "A breakout 2026 favorite pairing mathematician Hannah Fry and Vsauce's Michael Stevens for playful, surprisingly deep dives into scientific curiosities.",
      hnMentions: 7,
      hnQuote: 'The Rest is Science is great! Best new podcast of the year for sure.',
      hnQuoteAuthor: 'CSMastermind',
      hnCommentId: 50877048,
    },
    {
      id: 'darknet-diaries',
      rank: 10,
      collectionName: 'Darknet Diaries',
      artistName: 'Jack Rhysider',
      feedUrl: 'https://podcast.darknetdiaries.com',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts122/v4/3a/80/a7/3a80a7db-5620-f77b-9935-016e61cc2fbc/mza_9399859904175514567.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts122/v4/3a/80/a7/3a80a7db-5620-f77b-9935-016e61cc2fbc/mza_9399859904175514567.jpg/600x600bb.jpg',
      itunesId: '1296350485',
      applePodcastsUrl: 'https://podcasts.apple.com/us/podcast/darknet-diaries/id1296350485?uo=4',
      category: 'Tech & AI',
      summary:
        "Gripping true stories of cybercrime, penetration testing, and 80s/90s hacker culture told from a security researcher's perspective, with classic standouts like The Beirut Bank Job.",
      hnMentions: 7,
      hnQuote:
        'great storytelling that reminds me of Search Engine but deeper on a technical/geek level.',
      hnQuoteAuthor: 'dmschulman',
      hnCommentId: 50880473,
    },
    {
      id: 'signals-and-threads',
      rank: 11,
      collectionName: 'Signals and Threads',
      artistName: 'Ron Minsky (Jane Street)',
      feedUrl: 'https://feeds.simplecast.com/L9810DOa',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts125/v4/b8/fe/29/b8fe29d0-e6fa-165c-e005-10c199af2587/mza_15015618166344408110.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts125/v4/b8/fe/29/b8fe29d0-e6fa-165c-e005-10c199af2587/mza_15015618166344408110.jpg/600x600bb.jpg',
      itunesId: '1528917129',
      applePodcastsUrl:
        'https://podcasts.apple.com/us/podcast/signals-and-threads/id1528917129?uo=4',
      category: 'Tech & AI',
      summary:
        'Uncompromisingly deep software engineering conversations on systems performance, memory management, and deterministic simulation testing that reward undivided attention.',
      hnMentions: 6,
      hnQuote:
        'Signals and threads is a deep conversation that needs your undivided attention to appreciate and learn.',
      hnQuoteAuthor: 'wanderingmind',
      hnCommentId: 50882328,
    },
    {
      id: 'odd-lots',
      rank: 12,
      collectionName: 'Odd Lots',
      artistName: 'Joe Weisenthal & Tracy Alloway (Bloomberg)',
      feedUrl:
        'https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/8a94442e-5a74-4fa2-8b8d-ae27003a8d6b/982f5071-765c-403d-969d-ae27003a8d83/podcast.rss',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/f3/99/6a/f3996a52-e4a4-bf0d-b7d6-e376c4058568/mza_15550359494736224565.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/f3/99/6a/f3996a52-e4a4-bf0d-b7d6-e376c4058568/mza_15550359494736224565.jpg/600x600bb.jpg',
      itunesId: '1056200096',
      applePodcastsUrl: 'https://podcasts.apple.com/us/podcast/odd-lots/id1056200096?uo=4',
      category: 'Business & Economics',
      summary:
        "Bloomberg's wide-ranging markets, supply-chain, and macroeconomics show, famously praised by HN listeners for always finding the exact right niche guest.",
      hnMentions: 5,
      hnQuote: "it's a fantastic listen and Tracey & Joe cover a wide range of topics.",
      hnQuoteAuthor: 'throwaway6734',
      hnCommentId: 50881637,
    },
    {
      id: 'fall-of-civilizations',
      rank: 13,
      collectionName: 'Fall of Civilizations Podcast',
      artistName: 'Paul Cooper',
      feedUrl: 'https://anchor.fm/s/101adcf44/podcast/rss',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts113/v4/0a/06/85/0a0685c1-86d4-6f5d-27e4-75e1771d0bae/mza_3060333100547218575.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts113/v4/0a/06/85/0a0685c1-86d4-6f5d-27e4-75e1771d0bae/mza_3060333100547218575.jpg/600x600bb.jpg',
      itunesId: '1449884495',
      applePodcastsUrl:
        'https://podcasts.apple.com/us/podcast/fall-of-civilizations-podcast/id1449884495?uo=4',
      category: 'History',
      summary:
        'Cinematic, meticulously researched 4-hour audio documentaries tracing how ancient empires rose and collapsed—rare releases that HN listeners say are worth every month of wait.',
      hnMentions: 5,
      hnQuote: 'Fantastically produced and researched. My favorite podcast by far.',
      hnQuoteAuthor: 'sudofail',
      hnCommentId: 50880096,
    },
    {
      id: 'founders',
      rank: 14,
      collectionName: 'Founders',
      artistName: 'David Senra',
      feedUrl: 'https://feeds.megaphone.fm/DSLLC6297708582',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/ed/71/4f/ed714f67-f095-a4ef-f38e-d8c02300666a/mza_11432355988627368701.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/ed/71/4f/ed714f67-f095-a4ef-f38e-d8c02300666a/mza_11432355988627368701.jpg/600x600bb.jpg',
      itunesId: '1141877104',
      applePodcastsUrl: 'https://podcasts.apple.com/us/podcast/founders/id1141877104?uo=4',
      category: 'Business & Economics',
      summary:
        "High-energy distillations of biographies of history's most ambitious entrepreneurs and builders, praised for inspiring listeners to tackle hard things.",
      hnMentions: 4,
      hnQuote:
        'Always manages to get me back into the thinking that man exists to do great things.',
      hnQuoteAuthor: 'i-chuks',
      hnCommentId: 50902685,
    },
    {
      id: 'cheeky-pint',
      rank: 15,
      collectionName: 'Cheeky Pint',
      artistName: 'John Collison (Stripe)',
      feedUrl: 'https://feeds.transistor.fm/cheeky-pint-with-john-collison',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/39/58/7b/39587b37-a6e1-e96b-593d-621d5ec5292a/mza_6705197557754043928.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/39/58/7b/39587b37-a6e1-e96b-593d-621d5ec5292a/mza_6705197557754043928.jpg/600x600bb.jpg',
      itunesId: '1821055332',
      applePodcastsUrl: 'https://podcasts.apple.com/us/podcast/cheeky-pint/id1821055332?uo=4',
      category: 'Tech & AI',
      summary:
        "Candid, pub-table conversations with tech founders, executives, and builders hosted by Stripe co-founder John Collison—one of the thread OP's top 2026 picks.",
      hnMentions: 4,
      hnQuote: 'Cheeky Pint - Stripe, tech interviews',
      hnQuoteAuthor: 'rdl',
      hnCommentId: 50879559,
    },
    {
      id: 'revolutions',
      rank: 16,
      collectionName: 'Revolutions',
      artistName: 'Mike Duncan',
      feedUrl: 'https://rss.libsyn.com/shows/47475/destinations/159998.xml',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts/v4/fc/90/04/fc9004c7-afd6-4b5e-5033-0fb3dfd6c3a3/mza_7623711418780898276.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts/v4/fc/90/04/fc9004c7-afd6-4b5e-5033-0fb3dfd6c3a3/mza_7623711418780898276.jpg/600x600bb.jpg',
      itunesId: '703889772',
      applePodcastsUrl: 'https://podcasts.apple.com/us/podcast/revolutions/id703889772?uo=4',
      category: 'History',
      summary:
        "Sweeping narrative histories of political upheavals from the English and French Revolutions to Bolívar—plus Mike Duncan's inventive new Martian Revolution season.",
      hnMentions: 4,
      hnQuote: 'Revolutions podcast, by Mike Duncan. Especially the most recent season on Mars.',
      hnQuoteAuthor: 'dgrin91',
      hnCommentId: 50879040,
    },
    {
      id: 'ones-and-tooze',
      rank: 17,
      collectionName: 'Ones and Tooze',
      artistName: 'Adam Tooze & Cameron Abadi',
      feedUrl: 'https://feeds.megaphone.fm/FGP6717686883',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/4c/f4/f9/4cf4f9c9-0b54-76a9-110b-3f917077d8cd/mza_14899266276960930053.jpeg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/4c/f4/f9/4cf4f9c9-0b54-76a9-110b-3f917077d8cd/mza_14899266276960930053.jpeg/600x600bb.jpg',
      itunesId: '1584397047',
      applePodcastsUrl: 'https://podcasts.apple.com/us/podcast/ones-and-tooze/id1584397047?uo=4',
      category: 'Business & Economics',
      summary:
        'Economic historian Adam Tooze breaks down global macroeconomics, geopolitics, and climate through two weekly numbers with polymathic breadth.',
      hnMentions: 4,
      hnQuote:
        'rare among mainstream economists in understanding that economics is a fundamentally human construction entirely dependent on ecology and physics.',
      hnQuoteAuthor: 'bluebarbet',
      hnCommentId: 50883506,
    },
    {
      id: 'rational-reminder',
      rank: 18,
      collectionName: 'The Rational Reminder Podcast',
      artistName: 'Ben Felix, Cameron Passmore & Dan Bortolotti',
      feedUrl: 'https://rss.libsyn.com/shows/127327/destinations/763774.xml',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts113/v4/f0/30/81/f03081e3-1519-91f7-a7d7-9f7ecce8068c/mza_275116148720082316.png/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts113/v4/f0/30/81/f03081e3-1519-91f7-a7d7-9f7ecce8068c/mza_275116148720082316.png/600x600bb.jpg',
      itunesId: '1426530582',
      applePodcastsUrl:
        'https://podcasts.apple.com/us/podcast/the-rational-reminder-podcast/id1426530582?uo=4',
      category: 'Business & Economics',
      summary:
        'Evidence-based, no-nonsense investing and financial decision-making grounded in academic research rather than market hype.',
      hnMentions: 4,
      hnQuote:
        'Rational reminder - is one of the best no nonsense financial planning podcasts. Really leveled me off into the right mindset.',
      hnQuoteAuthor: 'nothercastle',
      hnCommentId: 50880543,
    },
    {
      id: 'corecursive',
      rank: 19,
      collectionName: 'CoRecursive: Coding Stories',
      artistName: 'Adam Gordon Bell',
      feedUrl: 'https://rss.libsyn.com/shows/112428/destinations/628353.xml',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts114/v4/d1/68/fa/d168faa0-54ad-137d-c936-b728cdb61a06/mza_6770579440872689479.png/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts114/v4/d1/68/fa/d168faa0-54ad-137d-c936-b728cdb61a06/mza_6770579440872689479.png/600x600bb.jpg',
      itunesId: '1330329512',
      applePodcastsUrl:
        'https://podcasts.apple.com/us/podcast/corecursive-coding-stories/id1330329512?uo=4',
      category: 'Tech & AI',
      summary:
        'Tightly edited narrative portraits of the human dramas behind real-world software, admired on HN for letting the story shine without getting lost in dry trivia.',
      hnMentions: 4,
      hnQuote:
        'I really like the way the host gets out of the way of the story. My favourite is the one on how the graphics calculator ended up in MacOS.',
      hnQuoteAuthor: 'tda',
      hnCommentId: 50886503,
    },
    {
      id: 'decoder-with-nilay-patel',
      rank: 20,
      collectionName: 'Decoder with Nilay Patel',
      artistName: 'Nilay Patel (The Verge)',
      feedUrl: 'https://feeds.megaphone.fm/recodedecode',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/45/b2/ea/45b2ea67-03e4-2eb9-b333-fdcd9ead3f80/mza_1465024791640209731.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/45/b2/ea/45b2ea67-03e4-2eb9-b333-fdcd9ead3f80/mza_1465024791640209731.jpg/600x600bb.jpg',
      itunesId: '1011668648',
      applePodcastsUrl:
        'https://podcasts.apple.com/us/podcast/decoder-with-nilay-patel/id1011668648?uo=4',
      category: 'Tech & AI',
      summary:
        'Sharp, substantive interviews with tech CEOs and industry leaders about how big organizations actually make decisions, recommended by HN regulars like Simon Willison.',
      hnMentions: 4,
      hnQuote:
        'Nilay Patel and David Pierce are really sharp, they have great guests, and I always come away with a new and useful perspective on things.',
      hnQuoteAuthor: 'simonw',
      hnCommentId: 50883202,
    },
    {
      id: 'volts',
      rank: 21,
      collectionName: 'Volts',
      artistName: 'David Roberts',
      feedUrl: 'https://api.substack.com/feed/podcast/193024.rss',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts122/v4/f4/ec/55/f4ec55b0-e781-4b63-d852-6e3ae373f407/mza_13099907872217237817.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts122/v4/f4/ec/55/f4ec55b0-e781-4b63-d852-6e3ae373f407/mza_13099907872217237817.jpg/600x600bb.jpg',
      itunesId: '1548554104',
      applePodcastsUrl: 'https://podcasts.apple.com/us/podcast/volts/id1548554104?uo=4',
      category: 'Science & Philosophy',
      summary:
        'Refreshing, deeply technical reporting on grid policy, permitting reform, and what is actually happening on the ground in the clean energy transition.',
      hnMentions: 4,
      hnQuote:
        "It's been really refreshing to hear about what's actually happening with the clean energy transition.",
      hnQuoteAuthor: 'samhclark',
      hnCommentId: 50880996,
    },
    {
      id: 'strong-songs',
      rank: 22,
      collectionName: 'Strong Songs',
      artistName: 'Kirk Hamilton',
      feedUrl: 'https://feeds.strongsongspodcast.com/main',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts112/v4/92/6c/21/926c2126-9a3e-1721-8a2a-b56828588ecc/mza_2461144758927510644.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts112/v4/92/6c/21/926c2126-9a3e-1721-8a2a-b56828588ecc/mza_2461144758927510644.jpg/600x600bb.jpg',
      itunesId: '1443417194',
      applePodcastsUrl: 'https://podcasts.apple.com/us/podcast/strong-songs/id1443417194?uo=4',
      category: 'Culture & Storytelling',
      summary:
        "Joyful, deeply knowledgeable musical dissections that pull apart beloved songs across genres to reveal why they work—even when they aren't your usual genre.",
      hnMentions: 4,
      hnQuote:
        "Kirk's insightful commentary about the nature of music and how it's made is intriguing, inspiring, and often crazily funny.",
      hnQuoteAuthor: 'hlship',
      hnCommentId: 50886200,
    },
    {
      id: 'lateral-with-tom-scott',
      rank: 23,
      collectionName: 'Lateral with Tom Scott',
      artistName: 'Tom Scott & David Bodycombe',
      feedUrl: 'https://feeds.megaphone.fm/lateralcast',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/ff/67/32/ff6732f6-9254-0d8f-5c83-eee0acd59abc/mza_4256109647887450644.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/ff/67/32/ff6732f6-9254-0d8f-5c83-eee0acd59abc/mza_4256109647887450644.jpg/600x600bb.jpg',
      itunesId: '1648140033',
      applePodcastsUrl:
        'https://podcasts.apple.com/us/podcast/lateral-with-tom-scott/id1648140033?uo=4',
      category: 'Culture & Storytelling',
      summary:
        'A relaxed comedy panel game where Tom Scott and guests reason through bizarre real-life lateral thinking puzzles—equal parts smart trivia and cozy listening.',
      hnMentions: 3,
      hnQuote: "It's an easy listen but you do learn some good general trivia.",
      hnQuoteAuthor: 'CSMastermind',
      hnCommentId: 50877013,
    },
    {
      id: 'latent-space',
      rank: 24,
      collectionName: 'Latent Space: The AI Engineer Podcast',
      artistName: 'swyx & Alessio',
      feedUrl: 'https://podcast.latent.space/feed.xml',
      artworkUrl100:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/5c/7d/2a/5c7d2ade-4458-04e8-9838-979d187712ed/mza_16100858243175777898.jpg/100x100bb.jpg',
      artworkUrl600:
        'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/5c/7d/2a/5c7d2ade-4458-04e8-9838-979d187712ed/mza_16100858243175777898.jpg/600x600bb.jpg',
      itunesId: '1674008350',
      applePodcastsUrl:
        'https://podcasts.apple.com/us/podcast/latent-space-the-ai-engineer-podcast/id1674008350?uo=4',
      category: 'Tech & AI',
      summary:
        'Applied AI engineering discussions and practitioner interviews built to help developers cut through the noise and track what actually matters in modern AI.',
      hnMentions: 3,
      hnQuote: 'Latent Space to keep track of AI developments.',
      hnQuoteAuthor: 'lvl256',
      hnCommentId: 50877100,
    },
  ],
};

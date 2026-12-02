# Tawin Newsreader

**Live:** <https://hidzirtawin.github.io/newsreader/>

A fast, static news reader built around a Flipboard-style magazine layout. It brings together regional publishers, live news radio and podcasts in one installable PWA — with no build step and no server-side runtime.

Built in the spirit of [OpenWire](https://github.com/AnsonLai/OpenWire) (AGPL-3.0), but implemented independently for this project.

## What's inside

- **In-app reader** — stories open in a reader overlay, never in a new tab. It extracts the article text and recovers automatically when a publisher or reader service fails: it retries another reader provider, remembers the provider that works for each domain, searches for a free syndicated copy, tries the publisher directly, then falls back to an archived copy or summary. No taps or approvals are needed, and Back returns to the feed at the same scroll position.
- **Listen mode** — the reader reads stories with an **in-app neural voice** by default, so every article and imported book can be listened to without installing a system voice. The voice runs locally in the browser (Piper, English and Chinese); a lighter fast model is chosen automatically on phones. Mobile Piper unlocks Web Audio directly from the Listen tap, then decodes and plays generated chunks through that active audio context to avoid delayed autoplay blocks. The device voice remains selectable as a fallback, alongside previous/next article buttons, pause/resume, auto-next control and pitch-preserved speed.
- **CarPlay and lock-screen controls** — podcast and radio playback publishes metadata through the Media Session API, so next/previous episode (or station), play/pause and ±15-second controls work from CarPlay, the lock screen and headphone controls.
- **Harian Metro and Berita Harian full text** — both Malaysian outlets publish their complete article bodies in their RSS `content:encoded`. The reader fetches that feed through a same-origin service-worker route and renders the full story in about a second, instead of stopping at the summary or waiting for an archive copy. An embedded-body fallback also handles pages that hide the article in script data.
- **Strictly latest-first** — the lead story and every card below it are ordered by publication time, newest at the top and older stories at the bottom. There is no editorial reshuffling.
- **Magazine feed** — lead story, two-column features, compact rows and mid-feed banners. Stories without photos fall back to clean text layouts.
- **Background crawl** — the service worker keeps a plain feed index (`data/feeds.json`) and refreshes publisher feeds in the background. It runs from periodic background sync (installed PWA, app closed), from a one-off sync event, and from a nudge whenever the app is sent to the background. Crawled XML is stored in Cache Storage and read by the app before it reaches for a proxy, so desks open with fresh headlines. While the app is open — even in a background tab — an in-page crawler also walks every desk a couple at a time. Feeds travel through a proxy waterfall that ends with Jina Reader, so a refresh still works when the free CORS proxies are down. For crawl-while-closed, install the app (Chrome or Edge, Add to Home Screen / Install) so periodic background sync is allowed.
- **Self-updating app** — a new deployed build is detected within five minutes, on returning to the app, and when opening it. When the app is idle it reloads itself; if you are reading or listening it waits until you close the story or leave the app, so updates no longer need a manual Reload on Android or iOS.
- **Auto-refresh** — every five minutes the app quietly checks a watch set of high-frequency wires and mastheads. New stories appear in a banner at the top; click it to bring the fresh edition forward without losing your place. A saved edition is replaced by live stories as soon as they arrive, so a desk never sits on a stale snapshot.
- **24-hour freshness window** — every article and video desk, including Magazine, Comedy and Islamic lectures, removes items without a verifiable publication time in the last 24 hours. The rule is enforced by the app, snapshot builder and Cloudflare Worker. Podcast and radio episode archives remain available as listening catalogs.
- **Search this desk** — instantly filter the current headlines by title, source or summary. The search works alongside Latest/Oldest sorting, clears on desk changes and shows a clear empty state when nothing matches.
- **Briefing desk** — a summary-first digest of the latest world, politics, business, tech, science, health, sport and culture stories. Each brief shows the headline and its summary on one screen, grouped by section, and opens the full article or Listen mode with one tap.
- **THE RAKE desk** — a dedicated **THE RAKE** sub-desk under CULTURE for Wei Koh’s luxury men’s style magazine, covering style and tailoring, watches, interviews and cover stars, and motoring, plus its appearance in the MAGAZINE and LIFESTYLE desks. Magazine content carries a longer window because it publishes monthly.
- **Magazine desk** — The Economist, Playboy, Penthouse, Rolling Stone, Pitchfork, NME, Maxim, TIME, WIRED, The New Yorker, Vanity Fair, Vogue, GQ, Cosmopolitan, Men’s Health, Popular Mechanics, Billboard, Bon Appétit, Epicurious, XXL, The Source, National Geographic, Reader’s Digest, Newsweek, The Atlantic, Smithsonian, New York Magazine, The Cut, Vulture, Food & Wine, Serious Eats, Allrecipes, Delish, Complex, HotNewHipHop, Esquire, Harper’s Bazaar and Runner’s World. Adult and men’s magazines are official publications; paywalled titles are kept in this desk and the reader finds free text or shows the summary.
- **Comedy desk** — stand-up clips and comedy videos from Key & Peele, Netflix Is A Joke, The Daily Show, Last Week Tonight, SNL, the late-night shows, Kill Tony, Theo Von, Don’t Tell Comedy, Dry Bar Comedy, Just For Laughs, The Chaser, Andrew Schulz, Tuesdays with Stories, Sam Morril, TigerBelly, Bad Friends, Tom Segura, Comedy Dynamics, The Adam Friedland Show, ShxtsNGigs and Max Amini, plus comedy news from Chortle, British Comedy Guide, Laughing Squid, The Comedy Bureau, The Hard Times and The A.V. Club.
- **Regional editions** — Top Stories, Briefing, Your Country, Video, World, US, UK, Europe, Middle East, Africa, Latin America, Asia, India, China, Russia, Australia, Canada, Singapore, Malaysia, Business, Tech, AI, Sports, Health, Science, Entertainment, Comedy, Islam, Politics, Finance and Lifestyle. **113 country desks** are available from the Your Country picker, kept out of the main tab strip so the header stays clean.
- **Singapore desk** — CNA, Mothership and Berita Harian Singapore.
- **Malaysia desk** — Malay Mail, Free Malaysia Today, Berita Harian, New Straits Times, Utusan Malaysia and Kosmo!.
- **Australia desk** — ABC News, 7NEWS, Guardian Australia, SBS News, The Sydney Morning Herald, The Age, The Examiner, The Nightly, The West Australian, CODE Sports, The Daily Telegraph, The Australian and Herald Sun.
- **China desk** — South China Morning Post, BBC China, CGTN, Global Times, People's Daily and Sixth Tone.
- **Russia desk** — The Moscow Times and Meduza (independent) alongside TASS and RT (state-aligned) so readers can compare official and independent accounts.
- **Free-only news edition** — every hard-paywalled or metered publisher (NYT, Bloomberg, FT, WSJ, The Economist, The Times, The Telegraph, The Washington Post, LA Times, The Straits Times, The Globe and Mail, Business Insider, SMH, The Age, SCMP, Nikkei, Herald Sun, The Australian and other News Corp titles) is removed from the news desks and feeds. Paywalled stories arriving through country feeds are filtered out. The **Magazine** desk is the deliberate exception: it carries official magazine feeds, including paywalled titles, and the reader recovers free text or shows the publisher summary.
- **Africa and Latin America desks** — BBC Africa, Premium Times, BBC Latin America, Folha de S.Paulo, O Globo, Clarín and La Nación.
- **Health desk** — one unified Health desk for ScienceDaily Health, KFF Health News, WHO, Medical Xpress, News-Medical, Healthline and NPR, with **MEN’S HEALTH** and **WOMEN’S HEALTH** subdesks. Women’s coverage includes reproductive and sexual health, fertility, pregnancy, menopause, and reporting from Medical Xpress, Women’s Health, Healthline, Medical News Today and Cleveland Clinic.
- **Medical Science & Research** — available from the Health subnav, inspired by No Wall Medicine’s free-to-read research approach. It covers 37 journal and public-health sources, including The Lancet and its specialty titles, BMJ Open, PLOS, eLife, Nature Communications, Scientific Reports, NEJM, JAMA, CDC and NIH. Includes 18 specialty filters, 8 study-format filters, publisher abstracts, and a free-full-text filter that finds open copies through OpenAlex. Thirteen standard medical calculators are included for education, not medical advice.
- **Malay & Indonesian video** — a dedicated MALAY/INDO desk with Berita Mediacorp, TV3/TV9, Astro Awani, Berita Harian, Harian Metro, Sinar Harian, KiniTV, The Star, Kompas TV, CNN Indonesia, Metro TV, tvOneNews and SEA Today, plus Sembang Ohh Yeahh, Kaupehal, Soutudeen, OKLETSGO and Sembang Seram clips.
- **Video desk** — live news channels (Sky News, Al Jazeera, DW, France 24, ABC News, Bloomberg TV and Astro Awani) plus on-demand video reports from BBC, Reuters, PBS, The Guardian and more, played in an in-app player. Live TV resolves each channel's current live video ID with every edition, so the player uses the active stream rather than a stale channel endpoint. Bahasa Malay live TV includes TV3, TV9, Berita RTM, RTM, TV2, Bernama TV, TV AlHijrah, Buletin TV3, Sinar Harian TV, MalaysiaGazette TV and Astro Awani, plus Indonesian Kompas TV, Metro TV and tvOne, Australian live news from ABC News Australia, 9 News, 7NEWS, SBS News, 10 News, Today, A Current Affair and The Project, English-language Islamic TV from Huda TV, Iqraa English, Peace TV English, Islam Channel, Eman Channel, Ahlul Bayt TV and Deen TV, plus Al Quran Al Kareem, Iqraa Quran, Al Sunnah Al Nabawiyah, Al Saudiya and Bahrain Quran.
- **Markets under Business** — the same TradingView market box used by No Wall News: a live ticker, US market status, clickable top movers and a crypto table sit above the Business desk.
- **Running & bodybuilding desks** — **RUNNING** covers marathon, trail, Hyrox, World Athletics, World Marathon Majors, Runner’s World, LetsRun, Canadian Running, Trail Runner, Athletics Weekly and Outside. **BODYBUILDING** covers Muscle & Fitness, Generation Iron, Fitness Volt, NPC News, BarBend, T-Nation, Iron Magazine, Muscle & Strength and Bodybuilding.com.
- **Sports highlights** — Premier League, Sky Sports Football and UEFA highlight videos in Football; England Rugby, World Rugby and Six Nations clips in Rugby Union; NRL tries and big plays in Rugby League; and NBA highlights in the NBA desk. A dedicated **FOOTBALL HIGHLIGHTS** desk sits beside Football under SPORTS and uses the same **Latest first / Oldest first** sort.
- **Sports desk** — a dedicated sub-navigation for All Sport, Football, Cricket, Rugby League, AFL, Rugby Union, Boxing, MMA, Tennis, Formula 1, Golf, NBA, NFL, Running, Bodybuilding and Fishing, using BBC Sport, The Guardian, FourFourTwo, Goal.com, ESPNcricinfo, BoxingScene, Sherdog, Autosport and CBS Sports. The AFL desk uses AFL.com.au, ESPN AFL, Zero Hanger, The Guardian AFL and Fox Sports AFL.
- **Wider world** — BBC, Reuters, AP, Al Jazeera, CNN, The Washington Post, NBC News, Fox News, USA Today, CBS, LA Times, NPR, CNBC, Bloomberg, Business Insider, The Guardian, Sky News, The Economist, SCMP, Nikkei Asia, The Japan Times, Yonhap, The Diplomat, RNZ, The Times of India, The Indian Express, NDTV, Mint, Arab News, The Jerusalem Post, Der Spiegel, Die Zeit, Corriere della Sera, la Repubblica, El Mundo, El País, Politico Europe, EUobserver, Foreign Policy, Foreign Affairs, Premium Times, Folha de S.Paulo, O Globo, Clarín, La Nación and more.
- **Live radio** — 22 news/current-affairs stations from Malaysia, Singapore, Australia, the UK, the US, Canada and France, with a sticky player while you browse.
- **Radio** — 107 stations, including **Homeclub SG**, a continuous YouTube-playlist station that opens in the in-app player. A new **Community & genres** section covers top hits, 90s, hip hop, britpop, britrock, techno, trance, house, deep house, EDM, dance, rave, rock, blues, punk, ska, indie pop, indie rock, running, marathon and workout radio, community radio, **Homeclub SG**, **MTV Classics**, **Britpop TV** and **SG Indie** (Singaporean indie only) playlist stations, plus **Sinar FM** for Malay rock/pop and **I-Radio Jakarta** for Indonesian rock/pop. Popular EDM stations include Capital Dance, Tomorrowland One World Radio, Ibiza X Radio, TechnoBase.FM, Dance Wave, Intense Radio and FG 93.8; Malaysian pop adds Era FM, HITZ and LITE FM, and Indonesian pop adds Hard Rock FM, FeMale Radio, Trax FM and RRI Pro 2. It also includes: Singapore (CNA 938, Money FM 89.3), Malaysia (Nasional FM, Radio Klasik, Traxx FM, Ai FM, Suria FM, 988, Fly FM, Hot FM, Sabah VFM, REDfm), Indonesia (RRI Pro 3, Elshinta, Sonora, RRI Pro 1/4, Gen FM, Prambors, Delta FM, Most, Jak 101, Bali stations), Australia, the UK, the USA, China, Saudi Arabia and the Middle East.
- **FOOD & DRINKS header** — a dedicated section with **FOOD REVIEW** (Melbourne, Victoria and world reviews), **DRINKS** (beer, wine, spirits, whisky and cocktails from Punch, Imbibe, The Whiskey Wash, Decanter, Wine Enthusiast, Brewbound, Craft Beer & Brewing and daily drinks wires) and **RECIPES** (cooking from around the world). Food and drinks use a seven-day recency window; every news desk keeps the 24-hour rule.
- **Revolution Watch desk** — a **REVOLUTION** sub-desk under CULTURE for Wei Koh’s Revolution Watch, covering news, watch reviews, technical deep dives, brands, interviews and opinion, alongside the main HOROLOGY desk.
- **Perfumes desk** — a **PERFUMES** sub-desk under CULTURE covering luxury fragrance, oud and attar, niche houses, launches and perfume reviews from Now Smell This, ÇaLeureBon, Australian Perfume Junkies, The Perfume Society, Perfumer & Flavorist, Cosmetics Business and daily fragrance wires.
- **Horology additions** — **Revolution (Wei Koh)** and the **Man of the Hour** series are included alongside HODINKEE, Monochrome, Fratello, aBlogtoWatch, Time+Tide, SJX, Quill & Pad and Worn & Wound.
- **CELEBRITY desk** — a dedicated top-level CELEBRITY header under CULTURE with **HOLLYWOOD**, **USA**, **UK** and **AUSTRALIA** sub-desks. It covers actors, red-carpet stories, gossip, rumours and breaking celebrity news from Deadline, TheWrap, E! Online, Page Six, TMZ, Us Weekly, Hollywood Life, Perez Hilton, People, BBC Entertainment & Arts, Metro, the Evening Standard, Mirror, WHO, Nine, news.com.au, ABC Australia and PerthNow.
- **Entertainment sub-desks** — All Entertainment, MOVIES and MUSIC. Movies covers IndieWire, Deadline, SlashFilm, The Playlist, FirstShowing, RogerEbert.com, The Film Stage and Bloody Disgusting; Music covers Billboard, Rolling Stone, Pitchfork, NME, Consequence, Stereogum, DIY, The Line of Best Fit, DJ Mag, The Quietus, BrooklynVegan, Clash, musicOMH and NPR Music.
- **Islamic lectures desk** — lecture and ceramah video from Ustaz Azhar Idrus, Ustaz Abdullah Khairi, Ustaz Kazim Elias and Lafaz Official, Ustaz Wadi Annuar, Ustazah Asma' Harun and Hanan Attaki.
- **Horology desk** — HODINKEE, Monochrome Watches, Fratello, aBlogtoWatch, Time+Tide, SJX, Quill & Pad, Revolution and Worn & Wound, plus Rolex, Grand Seiko, Omega, Patek Philippe, Audemars Piguet, Vacheron Constantin, Tudor, Breitling, TAG Heuer, Seiko, Citizen, Casio/G-Shock and watch-auction news.
- **Health coverage** — weight-loss breakthroughs, GLP-1 and obesity treatment, keto, nutrition, mental health, anxiety and therapy, men’s and women’s sexual health, and general medicine, kept within the unified Health desk and its subdesks.
- **AI desk** — deep research and analysis from MIT Technology Review, IEEE Spectrum, The Decoder, WIRED AI, Nature Machine Intelligence, Stanford HAI, Google DeepMind, OpenAI and Anthropic, plus AI safety, regulation, economy, work and machine-learning research. Deal posts, product round-ups and sponsored/affiliate items are filtered out.
- **Fishing desk** — 23 Victorian, Australian and international sources including Fishing World, Hooked Up, the Victorian Fisheries Authority, Port Phillip and Victoria fishing reports, Wired2Fish, Salt Strong, In-Fisherman, Bassmaster, Fly Fisherman, MidCurrent, Troutbitten, Gink & Gasoline, Sea Angler and Marlin, plus tide, moon, wind, pressure, water temperature, swell and sunrise/sunset conditions for Melbourne and Victorian spots including St Kilda, Williamstown, Werribee, Mornington, Queenscliff, Geelong, Phillip Island, Lakes Entrance and Apollo Bay.
- **Editorial filter** — promotional articles with deals, sale events, discount codes, sponsored/affiliate copy or shopping links are removed from every desk to keep the edition professional.
- **My library** — import TXT, Markdown, HTML, PDF and EPUB books, or paste an article link, and they are stored on the device for offline reading and listening. Imported documents open in the same reader with Listen, auto-next and speed controls.
- **Lifestyle desk** — cars and vehicles (Motor1, Car and Driver, Road & Track, Autocar, Carscoops, Jalopnik, CarExpert, Drive, Top Gear), male luxury and prestige (Robb Report, GQ, Esquire, Luxury Daily, Monocle, FashionBeans, The Manual, Ape to Gentleman) and women's fashion (Vogue, Elle, Harper's Bazaar, WWD, Fashionista), plus fragrance (Now Smell This, ÇaFleureBon, Australian Perfume Junkies, The Perfume Society, Fragrantica). Smoking, vaping and tobacco stories are filtered out everywhere.
- **Gaming desk** — PC, PlayStation, Xbox and Nintendo coverage plus releases, reviews, guides and updates from IGN, GameSpot, Eurogamer, PC Gamer, Rock Paper Shotgun, Kotaku, Push Square, Nintendo Life, Pure Xbox, GamesRadar+, Destructoid, PCGamesN, PlayStation Blog and PowerPyx.
- **Men's health** — a **MEN'S HEALTH** sub-desk inside Health covering fitness, testosterone, prostate and male fertility, men's sexual health, grooming and longevity, from Men's Health US/UK, Healthline, Medical News Today and Cleveland Clinic.
- **Just In strip** — newest five headlines with live timestamps on every desk, refreshed with the headlines every 5 minutes.
- **Fast listening** — speech speed now goes from 0.75× up to 4× for both the browser voice and Piper, with the chosen speed remembered.
- **Podcasts** — a grouped picker of 304 shows with category and podcast dropdowns (Singapore & Malaysia, Indonesia, Australia, SBS Languages, Leadership & Management, Men’s Improvement, AFL, Rugby League, Rugby Union, Premier League, Football, NBA, UK & Europe, US & Global, Business & Performance, Health & Fitness, Running & Workouts, Cycling, Olympic Sport, Health, Diet & Medical, Wellness & Beauty, Markets & Forecasting, Long-form & Culture, Watches, Fashion, Celebrity, Comedy, Mystery & Crime, Thriller & Audio Drama, Spy & Espionage, Soldier & Military, Christian & Catholic, Islam, Judaism, Buddhism, Hinduism, Jainism & Sikhism and Horror) with a full audio player (seek, ±15s, speed, volume, previous/next episode). It includes *Keluar Sekejap*, *The Daily*, *The Intelligence*, *WSJ What’s News*, *FT News Briefing*, *Big Take*, BBC *Global News Podcast*, *The News Agents*, *Up First*, *ABC News Daily*, *The Decibel*, *ST News Headlines*, *CNA Deep Dive*, *3 Things*, *The Rest Is Politics*, *The Daily Aus*, *BT Money Hacks*, *The Financial Coconut*, **The Goop Guide with Gwyneth Paltrow**, **Almost 30**, **EXPANDED Podcast by To Be Magnetic**, **Breaking Beauty Podcast**, **Fat Mascara**, **Gloss Angeles**, **The Dream Bigger Podcast**, **The Wellness Process**, **THEMOVE**, **The Cycling Podcast**, **The Roadman Cycling Podcast**, **Phil Gaimon Cycling Podcast**, **The Wild Ones Cycling Podcast**, **Olympics.com Podcast**, **Off The Podium - An Olympics Podcast**, **The Moments That Made Me** (Team GB), **The Olympic Mindset Podcast**, **Freakonomics Radio**, **Forward Guidance**, **Macro Voices**, **The Market Huddle**, **Excess Returns**, **Goldman Sachs Exchanges**, **Top Traders Unplugged**, **The Running Channel Podcast**, **The Strength Running Podcast**, **Coach Bennett’s Podcast**, **Ali on the Run Show**, **Mind Pump: Raw Fitness Truth**, **The Rich Roll Podcast**, **ZOE Science & Nutrition**, **The Proof with Simon Hill**, **The Peter Attia Drive**, **The Dr. Hyman Show**, **Nutrition Facts with Dr. Greger**, **Mayo Clinic Talks**, **The Curbsiders Internal Medicine Podcast**, **Real Health and Weight Loss Podcast**, **Half Size Me**, **Hamish & Andy**, **Rich Dad Radio Show**, **Intelligent Investment Today — The Warren Buffett Way**, **Warren Buffett On Demand**, plus Singapore/Malaysia shows (**Plan B**, **The Daily Ketchup**, **Yah Lah But**, **The Chic Code**, **CNA Money Talks**, **BFM Morning Brief**, **Malaysiakini Podcast**), Indonesian shows (**SBS Indonesian**, **Katadata Podcasts**, **Cuap Cuap Cuan**, **Mongabay Indonesia**), Australian politics (**Insiders**, **Politics with Michelle Grattan**), **AFL Daily**, **Real Footy**, **The Bye Round with James Graham**, **Bloke In A Bar**, **Rugby Union Weekly**, **The Rugby Pod**, **Stick to Football** (Roy Keane, Gary Neville and guests such as Thierry Henry), **Football Daily** (BBC), **The Athletic FC Podcast**, **Tifo Football Podcast**, **Men In Blazers**, **The Bill Simmons Podcast**, **The Hoop Collective**, **No Dunks**, **The Mismatch**, **All The Smoke**, **Gil's Arena**, **The Old Man and the Three**, **Craig Groeschel Leadership Podcast**, **Coaching for Leaders**, **The Leadership Podcast**, **Maxwell Leadership Podcast**, **No Bullsh!t Leadership**, **The Art of Manliness**, **ManTalks Podcast**, **The Evolved Caveman**, **The Men’s Self-Help Podcast**, **The American Masculinity Podcast**, **Order of Man**, **The Rest Is Football**, **The Joe Rogan Experience**, **Call Her Daddy**, **Stuff You Should Know**, **Planet Money**, **TED Talks Daily**, **Andrew Tate Speech Daily**, **The Nick Bare Podcast**, **Lex Fridman Podcast**, **The Jordan B. Peterson Podcast**, **Modern Wisdom**, **The Diary Of A CEO**, **The Shawn Ryan Show**, **PBD Podcast**, **Jocko Podcast**, **Huberman Lab**, **The Tim Ferriss Show**, **Flagrant**, **This Past Weekend w/ Theo Von**, **KILL TONY**, **Monday Morning Podcast**, **Your Mom's House**, **2 Bears, 1 Cave**, **Bad Friends**, **TigerBelly**, **WTF with Marc Maron**, **Conan O’Brien Needs A Friend**, **SmartLess**, **Comedy Bang! Bang!**, **How Did This Get Made?**, **The Tim Dillon Show**, **Matt and Shane's Secret Podcast**, **We Might Be Drunk**, **The HoneyDew**, **Off Menu**, **The Adam Buxton Podcast**, **The Little Dum Dum Club**, **The Chaser Report**, **We Saw That**, **The Wise Fools Pod**, **ShxtsNGigs**, **I Beg Your Pardon**, **Serial**, **Criminal**, **Casefile True Crime**, **Crime Junkie**, **Dateline NBC**, **Morbid**, **True Crime Garage**, **Phoebe Reads a Mystery**, **Shedunnit**, **Welcome to Night Vale**, **The Magnus Archives**, **Limetown**, **The Black Tapes**, **The White Vault**, **Tumanbay**, **SpyCast**, **True Spies**, **SpyTalk**, **The Spy Who**, **The Team House**, **The Jack Carr Channel**, **Mike Drop**, **Combat Story**, **War on the Rocks**, **The Bible in a Year**, **The Catechism in a Year**, **The Word on Fire Show**, **Timothy Keller Sermons**, **Ask Pastor John**, **Truth For Life**, **Pints With Aquinas**, **Omar Suleiman**, **Hamza Yusuf**, **Abdul Nasir Jangda**, **Suhaib Webb**, **Assim Al-Hakeem**, **Abdal Hakim Murad**, **Abu Bakr Zoud**, **Abu Taymiyyah**, **Yasmin Mogahed**, **Saad Tasleem**, **Navaid Aziz**, **Belal Assaad**, **Yaqeen Podcast**, **The Firsts**, **Mufti Menk**, **Yasir Qadhi**, **Qalam Institute Podcast**, **The Rabbi Manis Friedman Podcast**, **Unorthodox**, **18Forty Podcast**, **The Tikvah Podcast**, **Secular Buddhism**, **The Zen Studies Podcast**, **Insight Hour with Joseph Goldstein**, **Tricycle Talks**, **The Sadhguru Podcast**, **Chinmaya Mission**, **Jainism for Everyone**, **Basics of Sikhi Podcast** and **The Sikh Cast**, **Ustaz Azhar Idrus Official**, **Ustaz Wadi Annuar Official**, **Tanyalah Ustaz**, **Kawan Tanya Ustaz Jawab**, **Guane Tu Ustaz**, **The Deen Hustlers Show**, **Hanan Attaki**, **Tafsir Juz Amma**, **Adi Hidayat Official**, **The Whispering Woods**, **The NoSleep Podcast**, **Knifepoint Horror**, **Radio Rental**, **Spooked**, **Lore**, **PseudoPod**, **Full Body Chills** and **Astonishing Legends**.
- **Automatic podcast updates** — the Cloudflare Worker refreshes 12 shows every five minutes, cycling through all 249 shows in roughly 105 minutes. The dedicated **SBS Languages** group contains 68 verified SBS language-service feeds, including **SBS Bahasa Melayu**, SBS Indonesian, Cantonese, Mandarin, Arabic, Hindi, Vietnamese, and more. When a listener opens a show, the app checks the Worker first and falls back to its live RSS feed.
- **Headline sorting** — sport stories are kept out of Top Stories, World and the country desks and routed to the Sports desk, so the main news pages stay news-focused.
- **No paywalled sources in news desks** — only free-to-read outlets and the 407 No Wall News sources are listed. The Magazine desk is the only place where official paywalled magazines appear.
- **More from any publisher** — tap a source name on a story or the *Latest* button in the source library to open that publisher’s latest-first edition inside the app.
- **Canada desk** — CBC News, CBC Canada and CBC World.
- **中文 desk** — 中文新闻 from BBC 中文, DW 中文, RFI 中文, 联合国新闻 and 自由亚洲电台, alongside the English desks. Source titles and summaries stay in Chinese.
- **Public broadcasters** — SVT, NRK, NOS, ERR News, LSM, RTP Notícias, ORF, Tagesschau, ZDFheute, ERT News, Franceinfo, SABC News, KBS World, Voice of America and Radio Free Asia join BBC, ABC, CBC, NPR, PBS, DW, France 24, RFI, RTÉ, RNZ and SBS.
- **Source Library** — the control centre for every feed: it lists all sources by country, lets you search, enable/disable, open a publisher's latest, add your own RSS feed, and pick sources for custom topics. It stores no articles; it decides what the app may fetch. Disabling a source removes it everywhere without deleting your settings.
- **More free additions** — Tom's Hardware, 9to5Mac, MacRumors, Lifehacker, Rest of World, Live Science, Inside Climate News, Grist, Deadline, IndieWire, NME, Pitchfork, The A.V. Club, Bon Appétit, NHS England, The Texas Tribune, CalMatters and Honolulu Civil Beat.
- **Complete outlet directory** — all 407 outlets listed by No Wall News are in the source library, grouped by country, including every local outlet, with search and enable/disable controls.
- **Mobile desk picker** — on phones, the horizontally scrolling desk strip is replaced by one **Your Country / all desks** dropdown, so every category and country desk is reachable without sideways scrolling; desktop keeps the tab strip.
- **Your Country desk** — detects the country from the device time zone (with a country picker on every country desk) and shows free local headlines plus international coverage of that country.
- **Free-to-read news model** — like No Wall News, every news outlet and feed is free to read. The Magazine desk is the exception, carrying official paywalled magazines alongside free ones.
- **Find it free** — paste any article link from the menu and route it through the saved publisher rule, WallHop, Jina Reader or an archive copy.
- **Reading rules** — per-publisher routing through direct links, SMRY, RemovePaywall, UnWall, WallHop, Freedium, Jina Reader, Archive.is, Archive.today (archive.ph), Google Translate proxy, PrintFriendly or the Wayback Machine.
- **Customisation** — create topics with keywords and chosen sources, add any RSS/Atom feed, reorder/hide tabs, and export all settings as JSON.
- **PWA** — installable on iOS, Android and desktop, with an offline app shell and bundled editions.

Built-in topics refresh from the same-origin edition snapshot and a tiny `data/version.json` marker, so they do not depend on public CORS proxies. The snapshot includes 50+ country desks and the free-outlet expansion; custom topics and custom feeds still use the proxy waterfall when needed.

The default order is **Latest first**. Auto-refresh runs every five minutes while the page is visible and online. A background crawler also keeps the other desks warm: every few minutes it fetches two desks whose saved stories are older than ten minutes, so switching desks shows live headlines immediately. The crawler keeps working when the window is in the background; only one tab crawls at a time. Saved editions are treated as placeholders and swapped for live stories as soon as the crawl returns. Background refreshes never disturb the reader, scroll position or the audio player; manual refresh remains an explicit action.

## Run it

```bash
npm start
```

Open <http://localhost:4173>. Any static server works:

```bash
python3 -m http.server 8080
```

A local HTTP server is required for the service worker and the in-app reader proxy; opening `index.html` directly still loads the app, but PWA install/offline caching and the full reader service will not work.

## Refresh the bundled editions

```bash
npm run refresh
```

This fetches every configured RSS/Atom feed directly from the publisher, enriches missing photos from public article metadata, and rewrites:

- `data/news.json` — offline headlines per topic
- `data/podcasts.json` — podcast episodes
- `data/image-cache.json` — seven-day photo cache
- `data/publisher-url-cache.json` — resolved Google News publisher URLs

The script is safe to run on a schedule (cron, GitHub Actions, etc.). Keep photo lookups bounded if you add many feeds.

## Deploy

Any static host works: GitHub Pages, Cloudflare Pages, Netlify, Vercel, S3 or Nginx. Publish the repository root.

### Always-on crawler (Cloudflare Worker)

The app prefers a Cloudflare Worker at `https://newsreader-crawler.hidzir215.workers.dev` (`worker/`). Its cron runs **every 5 minutes**, fetches publisher feeds directly over the Worker runtime (no CORS proxies), merges the newest stories into a per-desk edition and stores it in Workers KV. Each invocation works through a rotating slice of the feed list with a wall-clock budget, so a full pass over all desks completes in roughly 15 minutes. The app reads `/data/news.json` and `/data/version.json` from the Worker first and silently falls back to the bundled GitHub Pages copy (and to its own in-browser crawl) if the Worker is unavailable.

To redeploy or move it to another account:

```bash
cd worker
npx wrangler login            # or set CLOUDFLARE_API_TOKEN
npx wrangler kv namespace create NEWSREADER_KV   # copy the id into wrangler.toml
npx wrangler deploy
```

Set `RUN_KEY` (`npx wrangler secret put RUN_KEY`) to allow a manual `GET /run?key=...` crawl. `/health` reports cursor, coverage and timing. Update `REMOTE_DATA_BASE` in `js/config.js` if the Worker moves.

The included workflow at `.github/workflows/refresh-news.yml` rebuilds the bundled news editions every 10 minutes and commits them back (GitHub treats scheduled runs as best-effort, which is why the app also crawls live feeds itself); `.github/workflows/refresh-podcasts.yml` refreshes podcast feeds every six hours. Enable GitHub Actions write permissions for the repository (or adapt the workflow to publish to your host) so the static snapshot stays fresh between client auto-refresh cycles.

## Notes on sources

- **The New Paper (Singapore)** stopped publishing in 2021 and no longer offers a working RSS feed, so it is not listed. Singapore coverage uses The Straits Times, CNA, Mothership and Berita Harian Singapore.
- Some Malaysian publishers no longer expose public RSS. The sources above are the ones that currently return usable feeds. You can add any new feed yourself under **Menu → Customize topics → RSS sources**.
- Several major mastheads (Herald Sun, The Australian, Reuters, AP, CNN, The Washington Post, NBC News, Fox News, USA Today, The Times, The Telegraph, The Independent, The Sydney Morning Herald and The Globe and Mail) block direct RSS clients. Tawin Newsreader uses each publisher's Google News index for those titles, then resolves the link to the publisher URL during `npm run refresh`. Resolved URLs are cached for 30 days. If a live wrapper cannot be resolved, clicking still follows Google's redirect to the publisher.
- Guardian feeds occasionally return HTTP 403 to non-browser clients. The refresh script uses browser-style requests; if a publisher rate-limits you, wait and run `npm run refresh` again.
- Radio streams belong to their broadcasters and can change without notice. The URLs here are public streams verified at build time.
- *Keluar Sekejap* is fetched from its official Anchor/Spotify for Podcasters RSS feed.

## Customise

- **Paywall rules** — **Menu → Paywall rules**. Add a domain, pick a reading tool, or reset to defaults. Click any badge on a story to change that publisher's rule in place.
- **Topics** — **Menu → Customize topics → Topics bar** to show, hide or reorder tabs.
- **New topic** — pick a preset or write keywords, then choose sources.
- **Sources** — add a name and feed URL, toggle built-in sources, or remove custom ones.
- **Quick URL** — **Menu → Open article URL** routes any link through a chosen tool and can remember that choice per site.
- **Export** — download topics, custom sources, rules and preferences as JSON.

All preferences live in `localStorage`; nothing is sent to a Tawin Newsreader server.

## Project structure

```
index.html                 app shell, dialogs and audio dock
css/styles.css             magazine theme, dark mode, radio/podcast UI
js/config.js               feeds, topics, radio stations, podcasts, rules
js/store.js                localStorage, topic/rule merging, caches
js/feedService.js          RSS/Atom parsing, proxies, curation, podcast parsing
js/archive.js              Archive.is and Wayback checks
js/app.js                  rendering, dialogs, player, interactions
scripts/refresh.mjs        offline snapshot generator
data/news.json             bundled headlines
data/podcasts.json         bundled episodes
server.mjs                 zero-dependency local static server
sw.js                      offline app shell
manifest.webmanifest       PWA metadata
icons/                     app icons
```

## Disclaimer

Headlines and photos belong to their publishers and link back to the original articles. Archive and reader tools are third-party services; availability and legality vary by publisher and jurisdiction. Use them responsibly and respect publishers' terms.

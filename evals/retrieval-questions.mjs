// What the retrieval spike searches and asks (retrieval-spike.mjs, #137). The filings are the latest 10-K and 10-Q of
// three companies on 12 December 2026, by URL, so a later run reads the same text. The questions were written from the
// filings before any search had run on them.
const ARCHIVES = "https://www.sec.gov/Archives/edgar/data";

export const FILINGS = [
  { symbol: "AAPL", company: "Apple", form: "10-K", filed: "2026-11-03", url: `${ARCHIVES}/320193/000032019326000026/aapl-20260926.htm` },
  { symbol: "AAPL", company: "Apple", form: "10-Q", filed: "2026-07-31", url: `${ARCHIVES}/320193/000032019326000020/aapl-20260627.htm` },
  { symbol: "NVDA", company: "NVIDIA", form: "10-K", filed: "2026-02-25", url: `${ARCHIVES}/1045810/000104581026000021/nvda-20260125.htm` },
  { symbol: "NVDA", company: "NVIDIA", form: "10-Q", filed: "2026-12-09", url: `${ARCHIVES}/1045810/000104581026000101/nvda-20261025.htm` },
  { symbol: "KO", company: "Coca-Cola", form: "10-K", filed: "2026-02-20", url: `${ARCHIVES}/21344/000162828026010047/ko-20251231.htm` },
  { symbol: "KO", company: "Coca-Cola", form: "10-Q", filed: "2026-10-28", url: `${ARCHIVES}/21344/000162828026067844/ko-20261002.htm` },
];

/**
 * `answer` matches the words that answer the question, so any passage of the company's with them is a right one: a
 * 10-Q often repeats its 10-K. `wording` is "filing" when the question uses the filing's own terms, as a search written
 * from a report would, and "own" when it asks in other words.
 *
 * `query` is what Claude would search for, since Claude calls the tool rather than a person: Haiku's first answer, word
 * for word, given the numbered questions alone, with no filings and no answers, and told only that the search matches
 * words and not meaning.
 */
export const QUESTIONS = [
  { id: "apple-taiwan", symbol: "AAPL", wording: "filing", question: "What does Apple say about supply from Taiwan?", query: "Apple Taiwan supply chain manufacturing concentration risk", answer: /Taiwan and Vietnam, in addition to sourcing/ },
  { id: "apple-services-margin", symbol: "AAPL", wording: "filing", question: "Why did Apple's Services gross margin percentage increase?", query: "Apple Services gross margin percentage increase reason", answer: /Services gross margin percentage increased/ },
  { id: "apple-china", symbol: "AAPL", wording: "filing", question: "Why did Apple's Greater China net sales increase?", query: "Apple Greater China net sales increase iPhone", answer: /Greater China net sales increased/ },
  { id: "apple-memory", symbol: "AAPL", wording: "own", question: "Could pricier chips squeeze Apple's profits?", query: "pricier chips memory component costs gross margin pressure", answer: /expects these trends to intensify/ },
  { id: "apple-search-deal", symbol: "AAPL", wording: "own", question: "Could Apple lose what it is paid for the default search engine on its phones?", query: "Google default search engine payments revenue share distribution agreement", answer: /licensing arrangements with Google/ },
  { id: "apple-europe", symbol: "AAPL", wording: "own", question: "Is Europe looking into how Apple lets app makers steer users to outside deals?", query: "European Commission anti-steering App Store developers link out", answer: /how developers may communicate and promote offers/ },
  { id: "apple-buyback", symbol: "AAPL", wording: "own", question: "How much money does Apple have left for buying back its own stock?", query: "share repurchase program remaining authorization Apple", answer: /remaining availability under the May 2025 program/ },
  { id: "nvidia-h200", symbol: "NVDA", wording: "filing", question: "What happened to NVIDIA's H200 sales to China?", query: "NVIDIA H200 China export license sales", answer: /small amounts of H200 products|no longer shipping H200s/ },
  { id: "nvidia-margin", symbol: "NVDA", wording: "filing", question: "Why did NVIDIA's gross margin increase in the third quarter of fiscal year 2027?", query: "NVIDIA gross margin increase third quarter fiscal 2027", answer: /Gross margin increased (from a year ago|to 74\.8%)/ },
  { id: "nvidia-commitments", symbol: "NVDA", wording: "filing", question: "How large are NVIDIA's supply and capacity commitments?", query: "NVIDIA supply commitments capacity purchase obligations", answer: /commitments to \$390 billion/ },
  { id: "nvidia-taiwan-review", symbol: "NVDA", wording: "filing", question: "What is NVIDIA's review of Taiwan deliveries of controlled products?", query: "NVIDIA Taiwan export controlled products review deliveries", answer: /review certain Taiwan deliveries/ },
  { id: "nvidia-big-buyers", symbol: "NVDA", wording: "own", question: "How dependent is NVIDIA on a few big buyers?", query: "NVIDIA customer concentration direct customers percentage revenue", answer: /direct customers? (each )?represented \d+%/ },
  { id: "nvidia-openai", symbol: "NVDA", wording: "own", question: "What is NVIDIA on the hook for if OpenAI can't pay its rent?", query: "NVIDIA OpenAI lease guarantee commitment", answer: /credit support guarantees – In|guarantee exposure declining|If OpenAI does not perform/ },
  { id: "nvidia-electricity", symbol: "NVDA", wording: "own", question: "Could a lack of electricity hold back demand for NVIDIA's chips?", query: "NVIDIA data center power electricity constraints demand", answer: /data center capacity or energy|secure capital and energy|energy for powering data centers/ },
  { id: "coke-irs", symbol: "KO", wording: "filing", question: "What is Coca-Cola's tax litigation with the IRS, and how much has it paid?", query: "Coca-Cola Sprint tax litigation IRS deposit payment", answer: /\$6\.0 billion it paid in response to the IRS/ },
  { id: "coke-bodyarmor", symbol: "KO", wording: "filing", question: "Why did Coca-Cola record an impairment of the BodyArmor trademark?", query: "Coca-Cola BodyArmor trademark impairment charge", answer: /revised projections of future operating results, including a slowing/ },
  { id: "coke-refranchising", symbol: "KO", wording: "filing", question: "What are the risks of Coca-Cola's refranchising activities?", query: "Coca-Cola refranchising bottling risks transaction", answer: /refranchising activities require significant attention/ },
  { id: "coke-nigeria", symbol: "KO", wording: "own", question: "Why did Coca-Cola sell less juice in Europe and Africa?", query: "Coca-Cola juice volume decline Europe Middle East Africa", answer: /sale of our finished product operations in Nigeria/ },
  { id: "coke-drought", symbol: "KO", wording: "own", question: "Could droughts hurt Coca-Cola's bottling plants?", query: "Coca-Cola drought water scarcity bottling plants", answer: /Water scarcity and poor quality could|resulting in water scarcity or flooding/ },
  { id: "coke-weight", symbol: "KO", wording: "own", question: "Are worries about people's weight bad for Coca-Cola's drinks?", query: "Coca-Cola obesity weight-loss GLP-1 sugar-sweetened beverage demand", answer: /Obesity and other health-related concerns may reduce|ongoing public concern about obesity/ },
];

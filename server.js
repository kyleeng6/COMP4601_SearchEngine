// ============================== COMP 4601 - Assignment #1 ============================== // 
/*
    Assignement #1
    COMP 4601
    Carleton University
    Kyle Eng
    101192595
*/

// ============================== MODULES + GLOBAL VARIABLES ============================== //

// EXPRESS  
const express = require('express');
const app = express();

// AXIOS
const axios = require('axios');

// PATH
const path = require('path');
const url = require('url');

// CRAWLER (+ CHEERIO)
const cheerio = require('cheerio');
const seeds = [
    'https://people.scs.carleton.ca/~davidmckenney/fruitgraph/N-0.html',
    'https://books.toscrape.com/',
];
const seed = seeds[0];                                                                 
let num_visited = 0;
let visited =  new Set();
let queue = [];      
const Crawler = require('crawler');
const crawler = new Crawler({
    maxConnections : 10,
    callback : handlePageData
});

// MONGODB
const uri = 'mongodb://127.0.0.1';
const { MongoClient, ObjectId } = require('mongodb');
const mc = new MongoClient(uri);
const db = mc.db('a1db');
const fruits = 'fruits';
const personal = 'personal';

// ELASTICLUNR
const elasticlunr = require('elasticlunr');
const fruits_index = elasticlunr(function () {
    this.addField('title');
    this.addField('body');
    this.setRef('uri');
});
const personal_index = elasticlunr(function () {
    this.addField('title');
    this.addField('body');
    this.setRef('uri');
});

// MATRIX - FOR PAGE RANK
const {Matrix} = require('ml-matrix');
const ALPHA = 0.1;    // ALPHA
const DIFF = 0.000001 // Acceptable difference for power iteration vector

// OTHER
const PORT = 3000;
const STOP_WORDS = ['a', 'an', 'the', 'is', 'it', 'and', 'like', 'with', 'some'];
const INVERTED_INDEX = {};
const MAX_DOCUMENTS = 1000;
const DSE_URL = "http://134.117.130.17:3000/searchengines";
const SERVER_URL = {request_url: `http://134.117.130.221:${PORT}`};
let CHOSEN_COLLECTION;

// ============================== SETUP ============================== //

// MIDDLEWARE
app.use(express.static(__dirname + '/public'));	// use public folder for serving static files
app.use(express.json());			
app.use(express.urlencoded({extended: true}));

// TEMPLATE ENGINE SETUP 
app.set('view engine', 'pug');
app.set('views', __dirname + '/views');

// Output the request method and url for each request sent to the server
app.use ((req, res, next)=> {
    console.log(`${req.method}: ${req.url}`);
    next();
});

// Event handler for when the crawler completes all tasks
crawler.on('drain', () => {
    // Remove all unvisted pages that were added
    const filter = { prIndex: undefined };
    db.collection(CHOSEN_COLLECTION).deleteMany(filter);
    console.log('[SUCCESS]=> Crawling finished.');
    // Calculate PageRank
    pageRank();
});

// ============================== MONGODB HELPER FUNCTIONS ============================== //

async function connectMongo() {
    try {
        await mc.connect();
    } catch(err) {
        console.log(`[ERROR]=> Failed connection to MongoDB database:  ${err}`);
    } finally {
        console.log(`[SUCCESS]=> Connected to MongoDB database.`);
    }
}

async function dropDB(collection) {
    try {
        await db.collection(collection).drop();
    } catch(err) {
        console.log(`[ERROR]=> Failed ${collection} to Drop Collections: ${err}`);
    } finally {
        console.log(`[SUCCESS]=> Successfully Dropped Collections.`);
    }
}

function isValidMongoObjectID(id) {
    // Check if it's a valid 24-bit hexadecimal string
    if (/^[0-9A-Fa-f]{6}$/.test(id)) {
      return true;
    }
  
    // Check if it's a valid 12-byte MongoDB ObjectId
    if (/^[0-9A-Fa-f]{24}$/.test(id)) {
      return true;
    }

    // Check if it's a valid integer
    if (!isNaN(id) && Number.isInteger(Number(id))) {
      return true;
    }

    return false;
}

// ============================== SERVER HELPER FUNCTIONS ============================== //
async function init_index() {
    try {
        const allPages = await db.collection(fruits).find().toArray();
        for (const page of allPages){
            // Update ElasticLunr Index
            fruits_index.addDoc(page);
            // Update Word Index
            if ((page.body != undefined) && (page.body !== null)){
                const words = parse(page.body);
                for (let i=0; i<words.length; i++) {
                    if (!(words[i] in INVERTED_INDEX)) {
                        INVERTED_INDEX[words[i]] = {};
                    }
                    INVERTED_INDEX[words[i]][page.uri] = (INVERTED_INDEX[words[i]][page.uri] || 0) + 1;
                }
            }
        }
    } finally {
        console.log(`[SUCCESS]=> ElasticLunr Fruits Index Initialized.`);
    }
    
    try {
        const allPages = await db.collection(personal).find().toArray();
        for (const page of allPages){
            // Update ElasticLunr Index
            personal_index.addDoc(page);
            // Update Word Index
            if ((page.body != undefined) && (page.body !== null)){
                const words = parse(page.body);
                for (let i=0; i<words.length; i++) {
                    if (!(words[i] in INVERTED_INDEX)) {
                        INVERTED_INDEX[words[i]] = {};
                    }
                    INVERTED_INDEX[words[i]][page.uri] = (INVERTED_INDEX[words[i]][page.uri] || 0) + 1;
                }
            }
        }
    } finally {
        console.log(`[SUCCESS]=> ElasticLunr Personal Index Initialized.`);
    }
    console.log(`[SUCCESS]=> Inverse Index Initialized.`);
}

async function startServer() {
    try {
        await init_index();
    } finally {
        app.listen(PORT, () => {
            console.log(`[SUCCESS]=> Your application is running on port ${PORT}`);
        });
    }

    // Put Request to Distrubted Search Engine Server
    axios.put(DSE_URL, SERVER_URL, {
        headers: {
            'Content-Type': 'application/json', // Set the content type to JSON
        },
    })
    .then(res => {
        console.log('PUT request successful');
        console.log('Response:', res.data);
    })
    .catch(err => {
        console.error('PUT request failed');
        console.error('Error:', err.response.data);
    });
    
}

async function startAPI() {
    // 1) Connect to MongoDB
    await connectMongo();

    // 2) Find which collection will be added to
    if (seed === seeds[0]) {
        CHOSEN_COLLECTION = fruits;
    } else if (seed === seeds[1]) {
        CHOSEN_COLLECTION = personal;
    }

    // 2.1 Check if DB is already populated
    // await dropDB();
    const count = await db.collection(CHOSEN_COLLECTION).countDocuments();
    if (count === MAX_DOCUMENTS) {
        console.log(`[SUCCESS]=> Crawl and PageRank Data loaded.`);
        startServer();
    } else {
        try {
            await dropDB(CHOSEN_COLLECTION);
        } finally {
            // Start Crawling
            console.log(`Starting Crawl.`);
            queue.push(seed)
            crawler.queue(queue[0]);
        }
    }
}

startAPI();

// ============================== OTHER HELPER FUNCTIONS ============================== //

// Content Filter
function parse(content) {
    const filtered_content = content
    .toLowerCase()                                          // Convert to lowercase for consistency
    .trim()                                                 // Remove leading/trailing whitespace
    .split(/\s+/)                                           // Split by Whitespace
    .map(token => token.replace(/[.,!?;:(){}[\]\n-]/g, "")) // Tokenization              
    .filter(token => !STOP_WORDS.includes(token));          // Stop Word Removal
    return filtered_content;
}

// CRAWLER 
async function handlePageData(err, res, done) {
    if (err) {
        console.error(`Error crawling: ${res.request.uri.href}: ${err}`);
    } else {
        console.log(`Crawled ${res.request.uri.href}`);
        queue.shift();
        const contentType = res.headers[`content-type`];
        const parsedURL = new URL(res.request.uri.href);
        const baseURL = `${parsedURL.protocol}//${parsedURL.host}`;

        // 1) Checking valid URL to crawl
        if (contentType && !contentType.includes(`text/html`) && !res.request.uri.href.startsWith(baseURL)) {
            console.log(`Skipping non-HTML and/or out-of-domain content for ${res.request.uri.href}`);
        } else {
            // 2) Parse Data
            let $ = res.$;
            const current_page = res.request.uri.href;
            const title = $(`title`).text();
            const body = $(`p`).text();
            visited.add(current_page);

             // 3) Outgoing Links
            let outgoingLinks = [];
            await $(`a`).each((_, element) => {
                if (element.attribs.href) {
                    const newLink = url.resolve(current_page, element.attribs.href);
                    if (!(outgoingLinks.includes(newLink))) {
                        outgoingLinks.push(newLink);
                    }
                    if (!visited.has(newLink)) {
                        visited.add(newLink);
                        queue.push(newLink);
                    }
                }
            });

            // 4) Incoming Links
            for (const link of outgoingLinks) {
                const filter = {uri: link};
                const page = await db.collection(CHOSEN_COLLECTION).findOne(filter);
                if (page === null) {
                    let pageObj = {
                        uri: link,
                        title: undefined,
                        body: undefined,
                        incoming: [current_page],
                        outgoing: [],
                        prIndex: undefined,
                        prScore: undefined
                    }
                    await db.collection(CHOSEN_COLLECTION).insertOne(pageObj);
                } else {
                    const update = {$addToSet : {incoming : current_page}}
                    await db.collection(CHOSEN_COLLECTION).updateOne(filter, update);
                }
            }
            
            // 5) Updating DB
            const filter = { uri : res.request.uri.href}
            const page = await db.collection(CHOSEN_COLLECTION).findOne(filter);
            let update;
            // console.log(index, num_visited);
            if (page === null) {
                update = {
                    $set: {
                        uri: res.request.uri.href,
                        title: title,
                        body: body,
                        incoming: [],
                        outgoing: outgoingLinks,
                        prIndex: num_visited++,
                        prScore: undefined
                    }
                }
            } else {
                update = {
                    $set: {
                        title: title,
                        body: body,
                        outgoing: outgoingLinks,
                        prIndex: num_visited++
                    }
                }
            }
            const options = { upsert: true };
            await db.collection(CHOSEN_COLLECTION).updateOne(filter, update, options);
        }
        
        // 6) Continue Crawl
        if (queue.length > 0) {
            // If crawling personal website limit crawl to 1000 pages
            if ((CHOSEN_COLLECTION === personal) && (num_visited < 1000)) {
                crawler.queue(queue[0]);
            } else if (CHOSEN_COLLECTION === fruits){
                crawler.queue(queue[0]);
            }
        }
    }
    done();
}

// PAGERANK
async function pageRank() {
    // Matrix + Vector Setup
    const allPages = await db.collection(CHOSEN_COLLECTION).find().toArray();
    const N = allPages.length;
    const prMatrix = Matrix.zeros(N, N);
    let x0 = Matrix.zeros(1, N);
    x0.set(0,0,1);

    // Step 1) Generate Adjacency Matrix
    for (let page of allPages) {
        const row = page.prIndex;
        for (let link of page.outgoing) {
            let filter = {uri : link}
            const page = await db.collection(CHOSEN_COLLECTION).findOne(filter);
            if (page) {
                const col = page.prIndex;
                prMatrix.set(row, col, 1);
            }
        }
    }
    
    // Step 2) Divide by number of 1s || 1/N(1000) if no 1s in row
    for (let row=0; row<prMatrix.rows; row++) {
        let count = 0;
        for (let col=0; col<prMatrix.columns; col++) {
            if (prMatrix.get(row, col) == 1) {count++;}
        }

        if (count === 0) {
            for (let col=0; col<prMatrix.columns; col++) {prMatrix.set(row, col, 1/N);}
        } else {
            for (let col=0; col<prMatrix.columns; col++) {
                if (prMatrix.get(row, col) == 1) {prMatrix.set(row, col, 1/count);}
            }
        }
    }
    // Step 3) Multiply the resulting matrix by (1- 𝝰)
    const flProb = 1-ALPHA;
    for (let row=0; row<prMatrix.rows; row++) {
        for (let col=0; col<prMatrix.columns; col++) {
            prMatrix.set(row, col, prMatrix.get(row, col)*flProb)
        }
    }

    // Step 4) Add 𝝰/N to each entry of the resulting matrix
    const tpProb = ALPHA/N;
    for (let row=0; row<prMatrix.rows; row++) {
        for (let col=0; col<prMatrix.columns; col++) {
            prMatrix.set(row, col, prMatrix.get(row, col)+tpProb)
        }
    }

    // Step 5) Power Iteration
    let count = 0
    while (true) {
        let xt = x0.mmul(prMatrix);
        // Calculate Euclidean Distance
        let sum = 0;
        for (let col = 0; col < xt.columns; col++) {
            const diff = xt.get(0, col) - x0.get(0, col);
            sum += diff * diff;
        }
        const euDist = Math.sqrt(sum);
        x0 = xt;
        count ++;
        if (euDist < DIFF) { break; }
    }

    // Step 6) Add as attribute to pages in the database.
    for (let col = 0; col < x0.columns; col++) {
        const filter = { prIndex : col }
        const update = { $set: { prScore: x0.get(0, col) } };
        await db.collection(CHOSEN_COLLECTION).updateOne(filter, update);
    }

    console.log(`[SUCCESS]=> Page Rank Values Initialized.`);
    // Start Server
    startServer();
}


// ============================== ROUTES ============================== //
app.get(['/', '/home'], sendHome);
app.get(['/personal', '/fruits'], sendResults);
app.get(['/personal/:id', '/fruits/:id'], sendPage);

// ============================== ROUTE HANDLING ============================== //
async function sendHome(req, res, err) {
    res.render('pages/home');
}

async function sendResults(req, res, err) {
    const site = req.path.split(`/`)[1];
	const query = req.query.q;
	const boost = req.query.boost || "false";
    const limit = +req.query.limit || 10;
    // console.log(site, query, boost, limit);

    // Input Validation
    let message = '';
    let flag = false;

    // Validating Search Query
    if ((query === '') || (query === undefined) || (query === null)) {
        message += 'Invalid Search Query Parameter. \n';
        flag = true;
    }

    // Validating Boost
    if (!((boost === 'true') || (boost === 'false'))) {
        message += 'Invalid Boost Parameter. \n';
        flag = true;
    }

    // Validating Limit
    if ((limit < 1) || (limit > 50) || (!Number.isInteger(limit))) {
        message += 'Invalid Limit Parameter. \n';
        flag = true;
    }

    // Validate Site Chosen
    const ChosenSite = site;
    if (!((site === fruits) || (site === personal))) {
        message += 'Invalid Site Chosen. \n';
        flag = true;
    }

    if (flag) {
        res.status(400).set('Content-Type', 'text/plain');
        res.send(message);
        return
    }

    // Calculate Results
    // 1) Get Index Scores for All Pages
    let results;
    if (ChosenSite === fruits) {
        results = fruits_index.search(query, {});
    } else if (ChosenSite === personal) {
        results = personal_index.search(query, {});
    }
    const uris = results.map(result => result.ref);
    const filter = { uri: { $in: uris } }
    let searchResults = await db.collection(ChosenSite).find(filter).toArray();
    for (let page of searchResults) {
        for (let result of results) {
            if (page.uri === result.ref) {
                page.score = result.score;
            }
        }
    }

    // 2) Second Add Page Rank boost (if chosen)
    if (boost == 'true') {
        for (let page of searchResults) {
            for (let result of results) {
                if (page.uri === result.ref) {
                    page.score *= page.prScore
                }
            }
        }
    }

    // 3) Sort List + limit # of results
    searchResults = searchResults.sort((a, b) => b.score - a.score).slice(0, limit);

    // 4) If not enough results are gathered, add in randomn ones
    if (searchResults.length < limit) {
        const ids = []
        for (let result in results) {
            ids.push(result._id)
        }
        const filter = {_id : {$nin: ids}};
        const extraResults = await db.collection(ChosenSite).find(filter).toArray();
        for (let result of extraResults) {
            // Break when the required amount of results are reached
            result.score = 0;
            searchResults.push(result)
            if (searchResults.length === limit) {
                break;
            };
        }

    }

    // 5) Send Results
    res.format ({
        'text/html': ()=> {
            res.status(200).set(`Content-Type`, `text/html`);
            res.render(`pages/search-results`, {searchResults: searchResults, site: ChosenSite});
        },
        'application/json': ()=> {
            const jsonList = [];
            for (const result of searchResults) {
                const page = {
                    name: `Kyle Eng`,
                    url: result.uri,
                    score: result.score,
                    title: result.title,
                    pr: result.prScore
                }
                jsonList.push(page);
            }
            res.status(200).set(`Content-Type`, `application/json`);
            res.json(jsonList);
        },
        'default': ()=> { 
            res.status(406).set(`Content-Type`, `text/plain`);
            res.send(`[ERROR] Requested format in Accept header is not supported.`);
        },
    });
    
}

async function sendPage(req, res, err) {
    const site = req.path.split('/')[1];
    const id = req.params.id;
    // console.log (site, id);

    // Input Validation
    let message = '';
    let flag = false;

    // Validate Site Chosen
    let ChosenSite = undefined;
    if (site === 'fruits') {
        ChosenSite = fruits;
    } else if (site === 'personal') {
        ChosenSite = personal;
    } else {
        message += 'Invalid Site Chosen. \n';
        flag = true;
    }

    // Validate ID
    let filter;
    let page;
    if (!isValidMongoObjectID(id)) {
        message += 'Invalid ID. \n';
        flag = true;
    } else {
        filter = {_id : new ObjectId(id)}
        page = await db.collection(ChosenSite).findOne(filter);
        if (page === null) {
            message += 'Invalid ID. \n';
            flag = true;
        }
    }

    if (flag) {
        res.status(400).set('Content-Type', 'text/plain');
        res.send(message);
        return
    }
    
    // Gather Term Frequency
    page.wordFrequency = {};
    let words = parse(page.body);
    for(const word of words) {
        if ((word in INVERTED_INDEX) && (!(word in page.wordFrequency))) {
            page.wordFrequency[word] = INVERTED_INDEX[word][page.uri];
        }
    }

    // Send Results
    res.format ({
        'text/html': ()=> {
            res.status(200).set('Content-Type', 'text/html').render('pages/page-data', {page: page, site: ChosenSite});
        },
        'application/json': ()=> {
            res.status(200).set('Content-Type', 'application/json').json(page);
        },
        'default': ()=> { 
            res.status(406).set('Content-Type', 'text/plain').send('[ERROR] Requested format in Accept header is not supported.');
        },
    });
}
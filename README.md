# Kyle Eng 101192595

## Running Locally

#### 1. Navigate to Working Directory (Server Folder)
    cd C:\Users\kylee\Downloads\COMP4601\comp4601_a1
    mongod --dbpath a1db
    npm start
    goto: http://localhost:3000/

## Connecting to OpenStack Instance
    goto: http://134.117.130.221:3000/

## Discussion Points

#### 1. How does your crawler work? What information does it extract from the page? How does it store the data? Is there any intermediary processing you perform to facilitate the later steps of the assignment?
    - Uses the crawler package.
        - Selection Policy:
            - Q5
        - Politeness Policy: maxConnections is set to 10. This is a limit on the number of HTTP requests that can be made simultaneously by the web crawler. Prevents overloading the web server.
    -Takes in a seed url, crawls it via a BFS-Search.
        - Incoming Links are stored during search.
    - I extract:
        - URL, Title, Body Contents, Incoming Links & Outgoing Links
    - In addition, I also set give each page an index which represents the visiting order.
        - This gives me a key in which I can easily setup the adjacency matrix for the page rank calculation.
    - Also pages have a prScore attribute
        - for the respective PageRank scores

#### 2. Discuss the RESTful design of your server. How has your implementation incorporated the various REST principles?
    - Uniform interface
        - In the case of HTTP, we have GET/POST/PUT/DELETE
        - Resource URI + HTTP method = request specification
    - Client-server decoupling
        - Clients interact with service through exchange of resource representations (e.g., JSON)
        - Representation consists of data, metadata, hypermedia, etc
    - Statelessness
        - No information about the client is required for the server to operate.
    - Cacheability
        - We cache the results of the crawl in a database
        - This allows us to quickly retrieve data for the client without have to re-crawl.
    - Layered-system architecture
        - The layered system is modeled by our distributed search engine.
            - When making a search though the distributed search engine, it calls upon each of the personal search engines to conduct smaller searches.
            - matches the idea that the layered system is broken into smaller 'parts' which achieve a smaller more concise function.

#### 3. Explain how the content score for the search is generated.
    - Without the PageRank boost:
        - Using the Vector Space Model (VSM). Applies tf-idf measure and cosine similarity
        - 3 main measurements:
            - Document Frequency (df)
                - # of Documents that contain a term
            - Term Frequency (tf) 
                - # of times a term appears in a document
            - Inverse Document Frequency (idf)
                - (log(N/df)), N = Total # of Documents
        - From these you can find the TF-IDF weight for a term.
            - What does this Weight mean ?
                - How much of the document is about the term
                - How rare the term is in general
            - So to get a high weight, we can:
                - increase occurences within a document
                - increase rarity
        - Next, we convert the search query + the rest of our documents into vector space models
        - The size of the angle between each document and the search refelcts its similariy.
            - We find this using cosine similarity.
                - cosine(0) = 0 = Weakest Match
                - cosine(90) = 1 = Strongest Match
                - Eg; Higher Scores = Better Match

    - When PageRank boost is selected:
        - Content scores are the standard ElasticLunr scores MULTIPLIED by the PageRank score for each page.
    
#### 4. Discuss the PageRank calculation and how you have implemented it.
    - Page Rank is calcualted after the crawl and stored in the database.
        - GOOD => we don't have to dynamically recreate the huge array every single time, 
        - GOOD => we don't have to use repeat a bunch of taxing searches + DB queries.
        - BAD => assumes the web pages are final, if the incoming/outgoing links change, we need to recrawl.
    - Algorithm:
        - Same as shown in the class slides:
            - Step 1) Generate Adjacency Matrix
            - Step 2) Divide by number of 1s
                - Step 2.1) Divide by 1/N(1000) if no 1s in row
            - Step 3) Multiply the resulting matrix by (1- 𝝰) (probability of following an outgoing link)
            - Step 4) Add 𝝰/N to each entry of the resulting matrix (probability of typiong in a new url and "teleporting" to the new page)
            - Step 5) Power Iteration
        - In addition) Add as an attribute(prScore) to the corresponding collection.
    
#### 5. How have you defined your page selection policy for your crawler for your personal site?
    - Breadth-First Crawl
    - Selection Policy
        - Considers only elements that:
            - are HTML content
            - are within the same domain
        - Why? 
            - Non-Html ressources like images will not have any text content which can be taken into account for a query so it is likely unecessary to crawl it.
            - Web-pages within the same domain allow me to map out a domain's structure faster than if I were to include external links.
    
#### 6. Why did you select the personal site you chose? Did you run into any problems when working with this site? How did you address these problems?
    - Parsing only HTML data
        - Non HTML ressources gave cherrio some problems because there would be no HTML elements on the imnage to extract.
        - To Solve:
            - Limited the crawl to contain only HTML ressources by checking if the content type of a page was stated to be HTML.
    - Making sure it stays in the same domain
        - Crawling every page was not feasible on the personal site as it can contain various outgoing links that would lead to different domains. This would cause the crawl to span over multiple thousands of pages before completing.
        - to Solve:
            - Limited crawl to only pages within the same domain. Done by examining the base URL and assuring that all queed links in the crawl contain the same base URL, ensuring they are in the same domain.
    - Word Frequency Index
        - On the personal site containing actual text data in the english language, a lot of filtwering had to be done.
        - Things like capitalization, punctuation etc would skew the word frequency.
        - To Solve:
            - I had to parse the body contents before storing them in the inverted index.
                - my parse did the following:
                    - changed all text to lowercase lettering
                    - trimmed off extra whitespace
                    - performed tokenization to remove punctuation
                    - perfromed Stop Word removal
    
#### 7. Critique your search engine. How well does it work? How well will it scale? How do you think it could be improved?
    - Overall I think my server is pretty well-optimized.
    - I increment incoming/outgoing links during the crawl which means:
        - I get the folliwng benefits:
            - Immediate Data Persistence: Data is saved to the database in real-time as pages are visited, ensuring that data is stored securely and minimizing the risk of data loss in case of system failures or interruptions.
            - Efficient Resource Usage: This approach can be more resource-efficient as you don't need to keep all network information in RAM memory throughout the crawling process.
        - The slight disadvantage to this though:
            - As the database grows, we conduct more numerous database queries which slow down the crawl.
    
    - Efficiency/Scalability Critiques
        
        - With elasticlunr, you have to query all the pages from the Database and then insert them into the ElastcLunr Index.
            - The web is very large and if this application were to scale to contain even more website data, we could potentially run out of RAM to store more data in the index.
                - A more scalable solution would be to make use of some sort of database.
                    - this provides scalabitlty to a larger dataset.
                    - Also has the benfit of persistence,
                        - meaning we wouldn't have to repopulate the index during every iteration (stop/start).
                    - Along that note the inverted index should also be stored in a databse for the same benefits.
        
        - BFS searching
            - In the open web, where websites can have varying sizes and structures, BFS may not be the most scalable approach. 
                - BFS searches every page at a cetain depth before dwelling deeper.
                - This can be good for discovering a wide range of pages, but poses the downside of:
                    - not prioritizing valuable and/or relevant content. 
                    - not discovering a lot of deep information about a certain topic (important content would be nested and at deeper levels)
        
        - The crawler behaviour could be improved
            - Re-Visit Policy
                - not implemented, but some pages may change over time. having a re-visit policy would be essential for scalabiltiy as we are currently not accounting for any changes on the webpage.
            - Parallelization Policy
                - Right now I have one thread/function running the crawler. 
                - To scale up, some sort of multi-processing/multi-threading could be used.

        - For the word frequency, many words could have multiple forms, eg; run, runnin and running
            - We could use stemming to extract the base and then see how many times the base appears to get a better sense of the actual word frequency.

        - For the boost functionality, having the content score multiplied by the page rank score seems to majorly bias the page rank score. In my opinion, the content score is more important and they should be weighted accordingly.
        - Images be ideal for viwing in an actual search engine. Having the crawler detect when an image ressource is crawled and then storing the image for later use is porbably a better idea then just disregarding this ressource in terms of real-world functionality.
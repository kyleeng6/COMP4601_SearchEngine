function init() {
	let boostCB = document.getElementById("boost");
	boostCB.addEventListener('change', function() {
		if (boostCB.checked) {
			boostCB.value = true;
		} else {
			boostCB.value = false;
		}
	});

	if (boostCB.checked) {
		boostCB.value = true;
	} else {
		boostCB.value = false;
	}
}

function searchQuery() {
	// Getting user input
    const site = document.getElementById('website').value;
	const query = document.getElementById('search-bar').value;
	const boost = document.getElementById('boost').value;
    const limit = document.getElementById('limit').value
    console.log(site, query, boost, limit);

    // AJAX Request
    let xhttp = new XMLHttpRequest();
    xhttp.onreadystatechange = function() {
        if (this.readyState == 4) {
            if (this.status == 200) {
                window.location.href = xhttp.responseURL;
            } else if (this.status == 400) {
                alert(xhttp.responseText);
            }
        }
    };

    xhttp.open('GET', `./${site}?q=${query}&boost=${boost}&limit=${limit}`);			
    xhttp.setRequestHeader('Content-Type', 'text/html');
    xhttp.setRequestHeader('Accept', 'text/html');
    xhttp.send();
}
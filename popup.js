document.addEventListener('DOMContentLoaded', function() {
    let profileData;

    chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
        chrome.scripting.executeScript({
            target: {tabId: tabs[0].id},
            function: getProfileData
        }, (results) => {
            if (results && results[0]) {
                profileData = results[0].result;
                document.getElementById('name').textContent = profileData.name;
                document.getElementById('title').textContent = profileData.title;


                document.getElementById('photo').src = profileData.photo;
                document.getElementById('username').textContent = profileData.username;

                const deckPayload = {
                    name: profileData.name,
                    title: profileData.title,
                    categories: [],
                    socials: {
                        linkedin: `https://www.linkedin.com/in/${profileData.username}`
                    }
                };

                document.getElementById('deck-data').textContent = JSON.stringify(deckPayload, null, 2);
            }
        });
    });

    document.getElementById('addToDeck').addEventListener('click', () => {
        chrome.storage.sync.get(['jwtToken'], function(result) {
            const authToken = result.jwtToken;

            if (authToken) {
                createSpeaker(authToken, profileData);
            } else {
                // Try to find token in an open Deck tab
                document.getElementById('status').textContent = 'Searching for token in open Deck tabs...';
                
                chrome.tabs.query({url: '*://deck.sinfo.org/*'}, function(tabs) {
                    if (tabs.length === 0) {
                        document.getElementById('status').textContent = 'Error: No auth token found and Deck is not open. Please open deck.sinfo.org in a tab and log in.';
                        return;
                    }

                    // Try injecting script into the first found Deck tab
                    const deckTab = tabs[0];
                    chrome.scripting.executeScript({
                        target: { tabId: deckTab.id },
                        func: () => {
                            // Order of preference based on screenshot
                            let token = localStorage.getItem('authToken');
                            if (!token) {
                                // Fallback to flutter specific key, removing quotes if stringified
                                let flutterToken = localStorage.getItem('flutter.jwt');
                                if (flutterToken) {
                                    // Remove quotes if present "eyJ..." -> eyJ...
                                    if (flutterToken.startsWith('"') && flutterToken.endsWith('"')) {
                                        token = flutterToken.slice(1, -1);
                                    } else {
                                        token = flutterToken;
                                    }
                                }
                            }
                            return token;
                        }
                    }, (results) => {
                        if (chrome.runtime.lastError) {
                            console.error(chrome.runtime.lastError);
                            document.getElementById('status').textContent = 'Error accessing Deck tab: ' + chrome.runtime.lastError.message;
                            return;
                        }

                        if (!results || !results[0] || !results[0].result) {
                            document.getElementById('status').textContent = 'Error: Found Deck tab but could not retrieve token. Are you logged in?';
                            return;
                        }

                        const foundToken = results[0].result;
                        // Save it for future use
                        chrome.storage.sync.set({'jwtToken': foundToken}, function() {
                            console.log('Token automatically retrieved and saved.');
                            document.getElementById('status').textContent = 'Token found! Creating speaker...';
                        });

                        // Proceed with creation
                        createSpeaker(foundToken, profileData);
                    });
                });
            }
        });
    });
});

function createSpeaker(authToken, profileData) {
    const deckPayload = {
        bio: profileData.title,
        name: profileData.name,
        title: profileData.title,
    };

    const apiUrl = 'https://deck.sinfo.org/api/speakers'; 

    fetch(apiUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `${authToken}`
        },
        body: JSON.stringify(deckPayload)
    })
    .then(response => {
        if (!response.ok) {
            return response.text().then(text => { throw new Error(text) });
        }
        return response.json();
    })
    .then(data => {
        console.log('Success:', data);
        console.log('Successfully added to Deck! Now adding socials and uploading photo...');
        document.getElementById('status').textContent = 'Speaker created. Updating details...';

        const speakerId = data.id;
        const contactId = data.contact;
        const imageUrl = profileData.photo;

        const socialsPayload = {
            mails: [],
            phones: [],
            socials: {
                facebook: null,
                skype: null,
                github: null,
                twitter: null,
                linkedin: profileData.username
            }
        };

        const socialsUrl = `https://deck.sinfo.org/api/contacts/${contactId}`;

        fetch(socialsUrl, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `${authToken}`
            },
            body: JSON.stringify(socialsPayload)
        })
        .then(response => {
            if (!response.ok) {
                return response.text().then(text => { throw new Error(text) });
            }
            return response.json();
        })
        .then(data => {
            console.log('Socials update success:', data);
            console.log('Socials updated successfully! Now uploading photo...');
            document.getElementById('status').textContent = 'Socials updated. Uploading photo...';

            return fetch(imageUrl);
        })
        .then(response => response.blob())
        .then(blob => {
            const formData = new FormData();
            formData.append('image', blob);

            const imageUploadUrl = `https://deck.sinfo.org/api/speakers/${speakerId}/image/internal`;

            return fetch(imageUploadUrl, {
                method: 'POST',
                headers: {
                    'Authorization': `${authToken}`
                },
                body: formData
            });
        })
        .then(response => {
            if (!response.ok) {
                return response.text().then(text => { throw new Error(text) });
            }
            return response.json();
        })
        .then(data => {
            console.log('Image upload success:', data);
            console.log('Photo uploaded successfully! Now creating participation...');
            document.getElementById('status').textContent = 'Photo uploaded. Participating...';

            const participationUrl = `https://deck.sinfo.org/api/speakers/${speakerId}/participation`;

            return fetch(participationUrl, {
                method: 'POST',
                headers: {
                    'Authorization': `${authToken}`
                }
            });
        })
        .then(response => {
            if (!response.ok) {
                return response.text().then(text => { throw new Error(text) });
            }
            return response.json();
        })
        .then(data => {
            console.log('Participation success:', data);
            document.getElementById('status').textContent = 'Speaker added successfully!';
        })
        .catch((error) => {
            console.error('Error during post-creation steps:', error);
            document.getElementById('status').textContent = `An error occurred: ${error.message}`;
        });
    })
    .catch((error) => {
        console.error('Error:', error);
        try {
            const errorData = JSON.parse(error.message);
            document.getElementById('status').textContent = `Error adding to Deck: ${errorData.message}`;
        } catch (e) {
            document.getElementById('status').textContent = `Error adding to Deck: ${error.message}`;
        }
    });

}

function getProfileData() {
    const nameElement = document.querySelector('h1');
    const name = nameElement ? nameElement.innerText : '';
    const titleElement = document.querySelector('.text-body-medium.break-words');
    const title = titleElement ? titleElement.innerText : '';
    let photo = '';
    if (name) {
        const photoElement = document.querySelector(`img[alt="${name}"]`);
        if (photoElement) {
            photo = photoElement.src;
        }
    }
    const username = window.location.pathname.split('/')[2];

    return { name, title, photo, username };
}

// Helper function to handle API responses
function handleResponse(response) {
    if (!response.ok) {
        return response.text().then(text => { throw new Error(text) });
    }
    return response.json();
}

// Helper function to update status message
function setStatus(message) {
    document.getElementById('status').textContent = message;
}

// Base API URL used by the extension
const API_BASE = 'https://deck2.sinfo.org';

document.addEventListener('DOMContentLoaded', function() {
    let profileData;
    let forceCreate = false;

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
        const deckPayload = {
	    bio: profileData.title,
            name: profileData.name,
            title: profileData.title,
        };

        const apiUrl = `${API_BASE}/api/speakers`; 

        chrome.storage.sync.get(['jwtToken'], function(result) {
            const authToken = result.jwtToken;

            if (!authToken) {
                setStatus('Error: JWT token not found. Please set it in the options page.');
                return;
            }

            // If forceCreate is true, skip duplicate check
            if (forceCreate) {
                setStatus('Adding speaker to Deck...');
                createSpeaker(apiUrl, authToken, deckPayload, profileData);
                return;
            }

            // First, check if a speaker with the same name already exists
            setStatus('Checking for duplicates...');
            
            const checkUrl = `${apiUrl}?name=${encodeURIComponent(profileData.name)}`;
            
            fetch(checkUrl, {
                method: 'GET',
                headers: {
                    'Authorization': `${authToken}`
                }
            })
            .then(response => {
                console.log('Duplicate check response status:', response.status);
                if (!response.ok) {
                    throw new Error('Failed to check for existing speakers');
                }
                return response.json();
            })
            .then(existingSpeakers => {
                // Check if any speaker with the exact same name exists
                const duplicateExists = existingSpeakers.some(speaker => 
                    speaker.name.toLowerCase() === profileData.name.toLowerCase()
                );

                if (duplicateExists) {
                    setStatus('Speaker already exists!');
                    console.warn('Duplicate speaker found:', existingSpeakers);
                    
                    // Change button to warning mode
                    const button = document.getElementById('addToDeck');
                    button.textContent = 'Create either way?';
                    button.classList.add('warning');
                    forceCreate = true;
                    return; // Stop the process
                }

                // No duplicate found, proceed with creation
                setStatus('Adding speaker to Deck...');

                createSpeaker(apiUrl, authToken, deckPayload, profileData);
            })
            .catch((error) => {
                console.error('Error:', error);
                try {
                    const errorData = JSON.parse(error.message);
                    setStatus(`Error adding to Deck: ${errorData.message}`);
                } catch (e) {
                    setStatus(`Error adding to Deck: ${error.message}`);
                }
            });
        });
    });
});

// Function to create speaker and perform all related operations
function createSpeaker(apiUrl, authToken, deckPayload, profileData) {
    fetch(apiUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `${authToken}`
        },
        body: JSON.stringify(deckPayload)
    })
    .then(handleResponse)
    .then(data => {
        console.log('Success:', data);
        console.log('Successfully added to Deck! Now adding socials and uploading photo...');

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

        const socialsUrl = `${API_BASE}/api/contacts/${contactId}`;

        fetch(socialsUrl, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `${authToken}`
            },
            body: JSON.stringify(socialsPayload)
        })
        .then(handleResponse)
        .then(data => {
            console.log('Socials update success:', data);
            console.log('Socials updated successfully! Now uploading photo...');

            return fetch(imageUrl);
        })
        .then(response => response.blob())
        .then(blob => {
            const formData = new FormData();
            formData.append('image', blob);

            const imageUploadUrl = `${API_BASE}/api/speakers/${speakerId}/image/internal`;

            return fetch(imageUploadUrl, {
                method: 'POST',
                headers: {
                    'Authorization': `${authToken}`
                },
                body: formData
            });
        })
        .then(handleResponse)
        .then(data => {
            console.log('Image upload success:', data);
            console.log('Photo uploaded successfully! Now creating participation...');

            const participationUrl = `${API_BASE}/api/speakers/${speakerId}/participation`;

            return fetch(participationUrl, {
                method: 'POST',
                headers: {
                    'Authorization': `${authToken}`
                }
            });
        })
        .then(handleResponse)
        .then(data => {
            console.log('Participation success:', data);
            setStatus('Speaker added successfully!');
            
            // Reset button to original state
            const button = document.getElementById('addToDeck');
            button.textContent = 'Add to Deck';
            button.classList.remove('warning');
        })
        .catch((error) => {
            console.error('Error during post-creation steps:', error);
            setStatus(`An error occurred: ${error.message}`);
        });
    })
    .catch((error) => {
        console.error('Error:', error);
        try {
            const errorData = JSON.parse(error.message);
            setStatus(`Error adding to Deck: ${errorData.message}`);
        } catch (e) {
            setStatus(`Error adding to Deck: ${error.message}`);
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

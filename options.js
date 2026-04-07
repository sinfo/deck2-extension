document.addEventListener('DOMContentLoaded', function() {
    const saveButton = document.getElementById('save');
    const jwtTokenInput = document.getElementById('jwtToken');
    const statusDiv = document.getElementById('status');

    // Helper function to show status message temporarily
    function showStatus(message) {
        statusDiv.textContent = message;
        setTimeout(() => {
            statusDiv.textContent = '';
        }, 3000);
    }

    // Load the saved token and display it in the input field
    chrome.storage.sync.get('jwtToken', function(data) {
        if (data.jwtToken) {
            jwtTokenInput.value = data.jwtToken;
        }
    });

    saveButton.addEventListener('click', function() {
        const jwtToken = jwtTokenInput.value;
        if (jwtToken) {
            chrome.storage.sync.set({'jwtToken': jwtToken}, function() {
                showStatus('Token saved successfully!');
            });
        } else {
            showStatus('Please enter a token.');
        }
    });
});
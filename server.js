require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const axios = require('axios');

const app = express();
app.use(bodyParser.json());

// Trim variables to prevent accidental spaces from copy-pasting
const WEBHOOK_VERIFY_TOKEN = process.env.WEBHOOK_VERIFY_TOKEN?.trim();
const GRAPH_API_TOKEN = process.env.GRAPH_API_TOKEN?.trim();
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID?.trim();

// 1. WEBHOOK VERIFICATION (Required by Meta)
app.get('/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (mode === 'subscribe' && token === WEBHOOK_VERIFY_TOKEN) {
        console.log('✅ WEBHOOK VERIFIED BY META');
        res.status(200).send(challenge);
    } else {
        res.sendStatus(403);
    }
});

// 2. RECEIVING MESSAGES FROM CUSTOMERS
app.post('/webhook', async (req, res) => {
    // Meta requires an immediate 200 OK response
    res.sendStatus(200);

    try {
        const body = req.body;

        if (body.object === 'whatsapp_business_account') {
            const entry = body.entry?.[0];
            const changes = entry?.changes?.[0];
            const message = changes?.value?.messages?.[0];
            
            // Ignore status updates (read, delivered, sent)
            if (!message) return; 

            const senderPhone = message.from;

            // SCENARIO A: User sent a standard text message
            if (message.type === 'text') {
                const incomingText = message.text.body;
                console.log(`\n💬 Text received from ${senderPhone}: "${incomingText}"`);
                
                await sendTextMessage(
                    senderPhone, 
                    "Hi! Welcome to SparkleWash 🧺. To book a pickup, please tap the 📎 (attachment) icon and share your Current Location."
                );
            }

            // SCENARIO B: User sent a Location Pin
            if (message.type === 'location') {
                const lat = message.location.latitude;
                const long = message.location.longitude;
                console.log(`\n📍 Location received from ${senderPhone}: ${lat}, ${long}`);
                
                await sendServiceOptions(senderPhone);
            }

            // SCENARIO C: User clicked an Interactive List or Button
            if (message.type === 'interactive') {
                const interactionType = message.interactive.type;
                
                if (interactionType === 'list_reply') {
                    const selectedServiceId = message.interactive.list_reply.id;
                    const selectedTitle = message.interactive.list_reply.title;
                    console.log(`\n👆 User selected service: ${selectedTitle} (${selectedServiceId})`);
                    
                    await sendTextMessage(senderPhone, `Order created for ${selectedTitle}. A pickup rider is being assigned.`);
                }
            }
        }
    } catch (err) {
        console.error("❌ Error processing webhook:", err.message);
    }
});

// 3. SENDING AN INTERACTIVE LIST TO THE CUSTOMER
async function sendServiceOptions(toPhoneNumber) {
    const data = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: toPhoneNumber,
        type: "interactive",
        interactive: {
            type: "list",
            header: { type: "text", text: "📍 Location Received!" },
            body: { text: "Please select your required service speed:" },
            footer: { text: "SparkleWash Laundry" },
            action: {
                button: "Select Service",
                sections: [
                    {
                        title: "Available Services",
                        rows: [
                            { id: "service_wash_fold", title: "🧺 Wash & Fold", description: "Delivery in 2 Days" },
                            { id: "service_steam_iron", title: "👔 Steam Iron", description: "Delivery in 1 Day" },
                            { id: "service_instant", title: "⚡ Instant Wash", description: "Same Day Delivery (Premium)" }
                        ]
                    }
                ]
            }
        }
    };

    try {
        console.log(`⏳ Attempting to send Service List to ${toPhoneNumber}...`);
        await axios({
            method: 'POST',
            url: `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`,
            data: data,
            headers: {
                'Authorization': `Bearer ${GRAPH_API_TOKEN}`,
                'Content-Type': 'application/json'
            }
        });
        console.log("✅ Service list sent successfully!");
    } catch (error) {
        console.error("❌ FAILED to send Service List:");
        console.error(error.response?.data?.error || error.message);
    }
}

// Simple text message sender helper with robust error catching
async function sendTextMessage(toPhoneNumber, textMsg) {
    try {
        console.log(`⏳ Attempting to send text reply to ${toPhoneNumber}...`);
        await axios({
            method: 'POST',
            url: `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`,
            data: {
                messaging_product: "whatsapp",
                to: toPhoneNumber,
                type: "text",
                text: { body: textMsg }
            },
            headers: {
                'Authorization': `Bearer ${GRAPH_API_TOKEN}`,
                'Content-Type': 'application/json'
            }
        });
        console.log("✅ Text reply sent successfully!");
    } catch (error) {
        console.error("❌ FAILED to send Text Message:");
        // This will print the EXACT reason Meta rejected the message
        console.error(JSON.stringify(error.response?.data?.error, null, 2) || error.message);
    }
}

app.listen(process.env.PORT || 3000, () => console.log(`🚀 Server running on port ${process.env.PORT || 3000} ${PHONE_NUMBER_ID} ${GRAPH_API_TOKEN} --- ${WEBHOOK_VERIFY_TOKEN} `));
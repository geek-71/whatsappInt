require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const axios = require('axios');

const app = express();
app.use(bodyParser.json());

const { WEBHOOK_VERIFY_TOKEN, GRAPH_API_TOKEN, PHONE_NUMBER_ID } = process.env;

// 1. WEBHOOK VERIFICATION (Required by Meta)
app.get('/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (mode === 'subscribe' && token === WEBHOOK_VERIFY_TOKEN) {
        console.log('WEBHOOK VERIFIED');
        res.status(200).send(challenge); // You must return the challenge exactly as received
    } else {
        res.sendStatus(403);
    }
});

app.listen(process.env.PORT, () => console.log(`Server running on port ${process.env.PORT}`));

// 2. RECEIVING MESSAGES FROM CUSTOMERS
app.post('/webhook', async (req, res) => {
    // Acknowledge receipt to WhatsApp immediately
    res.sendStatus(200);

    const body = req.body;

    if (body.object === 'whatsapp_business_account') {
        const entry = body.entry?.[0];
        const changes = entry?.changes?.[0];
        const message = changes?.value?.messages?.[0];

        if (!message) return; // Not a message event (e.g., status update)

        const senderPhone = message.from;

        // SCENARIO A: User sent a Location Pin
        if (message.type === 'location') {
            const lat = message.location.latitude;
            const long = message.location.longitude;
            console.log(`📍 Location received from ${senderPhone}: ${lat}, ${long}`);

            // Save location to your database here...

            // Trigger the bot to ask for the Service Type
            await sendServiceOptions(senderPhone);
        }

        // SCENARIO B: User clicked an Interactive List or Button
        if (message.type === 'interactive') {
            const interactionType = message.interactive.type;

            if (interactionType === 'list_reply') {
                const selectedServiceId = message.interactive.list_reply.id;
                console.log(`User selected service: ${selectedServiceId}`);

                // Example: if they chose 'service_instant'
                await sendTextMessage(senderPhone, "Order created for ⚡ Instant Service. A pickup rider is being assigned.");
            }
        }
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
            header: {
                type: "text",
                text: "📍 Location Received!"
            },
            body: {
                text: "Please select your required service speed:"
            },
            footer: {
                text: "SparkleWash Laundry"
            },
            action: {
                button: "Select Service",
                sections: [
                    {
                        title: "Available Services",
                        rows: [
                            {
                                id: "service_wash_fold",
                                title: "🧺 Wash & Fold",
                                description: "Delivery in 2 Days (Standard Rate)"
                            },
                            {
                                id: "service_steam_iron",
                                title: "👔 Steam Iron",
                                description: "Delivery in 1 Day (Standard Rate)"
                            },
                            {
                                id: "service_instant",
                                title: "⚡ Instant Wash",
                                description: "Same Day Delivery (Premium Rate)"
                            }
                        ]
                    }
                ]
            }
        }
    };

    try {
        await axios({
            method: 'POST',
            url: `https://graph.facebook.com/v18.0/${PHONE_NUMBER_ID}/messages`,
            data: data,
            headers: {
                'Authorization': `Bearer ${GRAPH_API_TOKEN}`,
                'Content-Type': 'application/json'
            }
        });
        console.log("Service list sent successfully!");
    } catch (error) {
        console.error("Error sending message:", error.response?.data || error.message);
    }
}

// Simple text message sender helper
async function sendTextMessage(toPhoneNumber, textMsg) {
    await axios({
        method: 'POST',
        url: `https://graph.facebook.com/v18.0/${PHONE_NUMBER_ID}/messages`,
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
}
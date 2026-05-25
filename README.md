# Voillet

Voillet is a voice-native Solana wallet prototype built to explore a more accessible and conversational crypto experience.

## What it is

Voillet is a frontend prototype of a Solana wallet with an AI assistant interface.
The idea is to let users interact with wallet information through text and voice, making crypto interactions more intuitive and accessible.

## Current capabilities

- Connect a Solana wallet
- Read wallet balances
- Read recent wallet activity
- Show receive flow / wallet address
- AI assistant interface for wallet-related read actions
- Voice input/output experimentation

## Project status

This is a prototype created for demo and pitch purposes.
It is not production-ready and should not be treated as a secure consumer wallet.

## Tech stack

- Next.js
- TypeScript
- Solana Wallet Adapter
- OpenAI
- ElevenLabs
- Helius
- Jupiter

## Local setup

1. Install dependencies:
   npm install

2. Create your local environment file:
   cp .env.example .env

3. Fill in your API keys inside `.env`

4. Run the development server:
   npm run dev

## Security

This repository should never contain real secrets.
Use only local `.env` files and rotate any key that may have been exposed previously.

## Notes

This repository is focused on demonstrating the product direction and interaction model.
A full production version would still require proper backend infrastructure, security hardening, transaction safety flows, and production-grade wallet architecture.
# Voillet

# Haveje IF Booking

Haveje IF Booking is a web app for managing bookings of venues managed by Havejeif. Members can find available times and submit booking requests, while administrators manage member accounts, facilities, opening hours, and booking decisions.

## What the app does

- Members can browse facilities, check available one-hour time slots, and request bookings with a team name, purpose, and participant count.
- Members can review their booking status, edit a booking's team name, or cancel a booking.
- Administrators can create and manage member accounts, configure facilities and opening hours, close individual time slots, and approve or reject booking requests.

Accounts are created by administrators; there is no public sign-up. New member accounts must be approved before they can use the booking features.

## Current hosted app

[Open Haveje IF Booking](https://havejeif.dyl-rafael.workers.dev/)

The app requires an account. Contact the s261569@dtu.dk if you need access and we will give you temporary admin and/or member account

We have not completed the DNS transfer so that the domain is according to the client needs.

## Technology

The frontend is built with React and Vite. Supabase provides authentication, the PostgreSQL database, access controls, and server-side functions.

For instructions to run or configure the project yourself, see BUILDING.md.

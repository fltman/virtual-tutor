#!/bin/zsh
# Startar Virtual Tutor. Läser ELEVENLABS_API_KEY från ~/.zprofile om den finns där men inte exporteras.
cd "${0:A:h}/.."
[ -f ~/.zprofile ] && source ~/.zprofile >/dev/null 2>&1
export ELEVENLABS_API_KEY
exec node server.js

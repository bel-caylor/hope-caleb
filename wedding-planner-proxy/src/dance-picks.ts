// Curated starting points, not Spotify chart rankings. The DJ chooses the version/tempo.
// Playlist imports are snapshots of the first ten tracks in supplied order.
export const PLAYLIST_PICKS: Record<string, { url: string; ids: string[] }> = {
  waltz: { url: "https://open.spotify.com/playlist/5DGoArhbehaUDYvzmbhLoK", ids: ["0Cvjlph1WGbwZY1PlMEtJY", "3mdA20HQwJ37OwrHmWGqfM", "1OS7hxx9qVP1MHrx9UYwTD", "1Ko3qmw2ItUEefsjDjpLWL", "03bmfGBqCztYCnT1hLnyCy", "56AecW9Anb0CY6HpgWvcg9", "3URb74mrpnRWY1HtTBEUKH", "0kcxKrUvHMOYIEqjJgnQHZ", "3ODF56f90W3qxDqxHAUi3v", "4HMVeqf1r9cH240Ann9sJ3"] },
  swing: { url: "https://open.spotify.com/playlist/7wKdcQHBZWFXoXBbZ2mNXq", ids: ["3mRM4NM8iO7UBqrSigCQFH", "2grjqo0Frpf2okIBiifQKs", "32OlwWuMpZ6b0aN2RZOeMS", "7Fq9RwQxSn3kW85PrDUf0M", "1xsY8IFXUrxeet1Fcmk4oC", "6x4tKaOzfNJpEJHySoiJcs", "452KBpASS5lZLeJWX9Ixub", "0ZXia0LUmj7r0CK5YOWdTu", "2DLWI4VOubzIDyEegE5wb0", "0ikz6tENMONtK6qGkOrU3c"] }
};
export const DANCE_PICKS: Record<string, [string, string][]> = {
  line: [
    ["Cupid Shuffle", "Cupid"], ["Cha Cha Slide", "DJ Casper"], ["Electric Boogie", "Marcia Griffiths"],
    ["Wobble", "V.I.C."], ["Boot Scootin' Boogie", "Brooks & Dunn"], ["Copperhead Road", "Steve Earle"],
    ["Good Time", "Alan Jackson"], ["Watermelon Crawl", "Tracy Byrd"], ["The Git Up", "Blanco Brown"], ["Cotton Eye Joe", "Rednex"]
  ],
  slow: [
    ["At Last", "Etta James"], ["Can't Help Falling in Love", "Elvis Presley"], ["Perfect", "Ed Sheeran"],
    ["All of Me", "John Legend"], ["Thinking out Loud", "Ed Sheeran"], ["Make You Feel My Love", "Adele"],
    ["A Thousand Years", "Christina Perri"], ["Wonderful Tonight", "Eric Clapton"], ["Unchained Melody", "The Righteous Brothers"], ["You Are the Best Thing", "Ray LaMontagne"]
  ],
  salsa: [
    ["Vivir Mi Vida", "Marc Anthony"], ["Valió la Pena", "Marc Anthony"], ["La Vida Es un Carnaval", "Celia Cruz"],
    ["Quimbara", "Celia Cruz"], ["Llorarás", "Oscar D'León"], ["Rebelión", "Joe Arroyo"],
    ["Idilio", "Willie Colón"], ["El Cantante", "Héctor Lavoe"], ["Brujería", "El Gran Combo de Puerto Rico"], ["Pedro Navaja", "Willie Colón"]
  ],
  waltz: [
    ["Come Away With Me", "Norah Jones"], ["Moon River", "Andy Williams"], ["Tennessee Waltz", "Patti Page"],
    ["Fascination", "Nat King Cole"], ["Edelweiss", "Julie Andrews"], ["Que Sera, Sera", "Doris Day"],
    ["You Light Up My Life", "Debby Boone"], ["The Blue Danube", "Johann Strauss II"], ["Waltz of the Flowers", "Pyotr Ilyich Tchaikovsky"], ["Waltz No. 2", "Dmitri Shostakovich"]
  ],
  swing: [
    ["In the Mood", "Glenn Miller"], ["Sing, Sing, Sing", "Benny Goodman"], ["Jump, Jive An' Wail", "The Brian Setzer Orchestra"],
    ["Boogie Woogie Bugle Boy", "The Andrews Sisters"], ["It Don't Mean a Thing", "Duke Ellington"], ["Fly Me to the Moon", "Frank Sinatra"],
    ["L-O-V-E", "Nat King Cole"], ["Beyond the Sea", "Bobby Darin"], ["Ain't That a Kick in the Head", "Dean Martin"], ["Zoot Suit Riot", "Cherry Poppin' Daddies"]
  ],
  "two-step": [
    ["Amarillo by Morning", "George Strait"], ["All My Ex's Live In Texas", "George Strait"], ["Neon Moon", "Brooks & Dunn"],
    ["Chattahoochee", "Alan Jackson"], ["Here in the Real World", "Alan Jackson"], ["Forever and Ever, Amen", "Randy Travis"],
    ["Fishin' in the Dark", "Nitty Gritty Dirt Band"], ["Wagon Wheel", "Darius Rucker"], ["Check Yes Or No", "George Strait"], ["Brand New Man", "Brooks & Dunn"]
  ],
  bachata: [
    ["Obsesión", "Aventura"], ["Propuesta Indecente", "Romeo Santos"], ["Bachata Rosa", "Juan Luis Guerra"],
    ["Burbujas de Amor", "Juan Luis Guerra"], ["Stand by Me", "Prince Royce"], ["Darte un Beso", "Prince Royce"],
    ["Corazón Sin Cara", "Prince Royce"], ["Bachata en Fukuoka", "Juan Luis Guerra"], ["La Bachata", "Manuel Turizo"], ["Te Extraño", "Xtreme"]
  ],
  party: [
    ["September", "Earth, Wind & Fire"], ["I Wanna Dance with Somebody", "Whitney Houston"], ["Dancing Queen", "ABBA"],
    ["Uptown Funk", "Mark Ronson"], ["Shut Up and Dance", "WALK THE MOON"], ["Can't Stop the Feeling!", "Justin Timberlake"],
    ["Celebration", "Kool & The Gang"], ["Don't Stop Believin'", "Journey"], ["24K Magic", "Bruno Mars"], ["Happy", "Pharrell Williams"]
  ],
  other: [
    ["Twist and Shout", "The Beatles"], ["Shout", "The Isley Brothers"], ["Let's Twist Again", "Chubby Checker"],
    ["Footloose", "Kenny Loggins"], ["Love Shack", "The B-52's"], ["Sweet Caroline", "Neil Diamond"],
    ["Don't Stop Me Now", "Queen"], ["You Make My Dreams", "Daryl Hall & John Oates"], ["Walking on Sunshine", "Katrina & The Waves"], ["We Are Family", "Sister Sledge"]
  ]
};

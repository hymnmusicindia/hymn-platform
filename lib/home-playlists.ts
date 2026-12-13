/** Existing public HYMN playlists, also showcased on the services page. */
export const homePlaylists = [
  { title: 'Dusk Till Dawn', cover: '/assets/playlist-images/previews/dusk-till-dawn-playlist-cover.webp', href: 'https://open.spotify.com/playlist/2soKoURWSXnWJ48ygivet8' },
  { title: 'Indie Hits', cover: '/assets/playlist-images/previews/indie-hits-playlist-cover.webp', href: 'https://open.spotify.com/playlist/5XZL9kya8MYerEUJsvzyyR' },
  { title: 'Ungatekept Gems', cover: '/assets/playlist-images/previews/ungatekept-gems-playlist-cover.webp', href: 'https://open.spotify.com/playlist/6SMKwPUHU0T7HKiaz4Qcvv' },
  { title: 'Fresh Releases', cover: '/assets/playlist-images/previews/fresh-releases-playlist-cover.webp', href: 'https://open.spotify.com/playlist/1Gx9l9GVerLbzL3Wc7HPBK' }
] as const;

export function playlistCoverUrl(image:string|number){
 const names:Record<string,string>={1:'dusk-till-dawn',2:'indie-hits',3:'fresh-releases',4:'ungatekept-gems'};
 return `/assets/playlist-images/previews/${names[String(image)]||'fresh-releases'}-playlist-cover.webp`;
}

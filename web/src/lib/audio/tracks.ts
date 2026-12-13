// Full music tracks to test an EQ with. They aren't in the repo. tools/music/build.py turns each
// source file into an AAC file, a lossless FLAC and a cover in public/music, and lists them in
// tracks.json. The live site streams them from the music server. Only listed tracks show in the
// player. They stream rather than load whole, so a long track starts right away.

export interface Track {
	id: string;
	title: string;
	artist: string;
}

export const TRACKS: Track[] = [
	{ id: 'september', title: 'September', artist: 'Earth, Wind & Fire' },
	{ id: 'one-more-time', title: 'One More Time', artist: 'Daft Punk' },
	{ id: 'lose-yourself-to-dance', title: 'Lose Yourself to Dance', artist: 'Daft Punk, Pharrell Williams' },
	{ id: 'mr-blue-sky', title: 'Mr. Blue Sky', artist: 'Electric Light Orchestra' },
	{ id: 'worlds-greatest-game-show', title: "The World's Greatest Game Show", artist: 'Embark Studios, Sailor & I' },
	{ id: 'merry-go-round-of-life', title: 'Merry-Go-Round of Life', artist: 'Joe Hisaishi' },
	{ id: 'koopa-beach', title: 'Koopa Beach (Super Mario Kart)', artist: 'The OneUps' },
	{ id: 'walk-through-the-park', title: 'Walk Through the Park', artist: 'TrackTribe' },
	{ id: 'rocket-man', title: "Rocket Man (I Think It's Going to Be a Long, Long Time)", artist: 'Elton John' },
	{ id: 'dont-bring-me-down', title: "Don't Bring Me Down", artist: 'Electric Light Orchestra' },
	{ id: 'lady-hear-me-tonight', title: 'Lady (Hear Me Tonight)', artist: 'Modjo' },
	{ id: 'a-horse-with-no-name', title: 'A Horse with No Name', artist: 'America' },
	{ id: 'hooked-on-a-feeling', title: 'Hooked On A Feeling', artist: 'Blue Swede, Björn Skifs' },
	{ id: 'breezin', title: "Breezin'", artist: 'George Benson' },
	{ id: 'punching-out', title: 'Punching Out', artist: 'Embark Studios' },
	{ id: 'rydeen', title: 'RYDEEN (2018 Bob Ludwig Remaster)', artist: 'Yellow Magic Orchestra' },
	{ id: 'starship-syncopation', title: 'Starship Syncopation', artist: 'Cory Wong, Metropole Orkest, Jules Buckley' },
	{ id: 'looking-up', title: 'Looking Up', artist: 'CASIOPEA' },
	{ id: 'samuraizu', title: 'Samuraizu', artist: 'Spectrum' },
	{ id: 'giorgio-by-moroder', title: 'Giorgio by Moroder', artist: 'Daft Punk' },
	{ id: 'up-above', title: 'UP ABOVE (2020 Remaster)', artist: '和田アキラ' },
	{ id: 'mountains', title: 'Mountains', artist: 'Hans Zimmer' },
	{ id: 'the-next-chapter', title: 'The Next Chapter', artist: 'Organ Freeman' },
	{ id: 'inner-cell', title: 'Inner Cell', artist: 'King Gizzard & The Lizard Wizard' },
];

/** Where the tracks are hosted. Dev plays them from there too, since they aren't in the repo.
 *  VITE_MUSIC_URL points somewhere else, like a local copy. */
const HOSTED_MUSIC_URL = 'https://db.20khz.app/music/';
const MUSIC_URL = import.meta.env.VITE_MUSIC_URL || HOSTED_MUSIC_URL;

/** An uploaded track's files, as tools/music/build.py lists them. */
export interface TrackFiles {
	seconds: number;
	lossy: string;
	lossless: string;
	cover?: string;
	/** The cover at 128 pixels, for lists and the player dock. */
	thumb?: string;
}

/** Which tracks are uploaded. None when the list can't be fetched. */
export async function loadTrackFiles(): Promise<Record<string, TrackFiles>> {
	try {
		const response = await fetch(`${MUSIC_URL}tracks.json`, { cache: 'no-cache' });
		return response.ok ? ((await response.json()) as Record<string, TrackFiles>) : {};
	} catch {
		return {};
	}
}

export function trackUrl(file: string): string {
	return new URL(file, new URL(MUSIC_URL, location.href)).href;
}

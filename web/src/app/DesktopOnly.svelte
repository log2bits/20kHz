<script lang="ts">
	// What phones and tablets get instead of the app, which is made for a mouse and a big screen.
</script>

<div class="desktop-only">
	<h1>20kHz</h1>
	<p>20kHz is made for a computer, with a mouse and a big screen. Open this page in a desktop browser to use it.</p>
</div>

<style>
	.desktop-only {
		min-height: 100dvh;
		display: grid;
		place-content: center;
		gap: var(--paragraph);
		padding: var(--group);
		text-align: center;
	}
	h1 {
		margin: 0;
		font-size: var(--size-heading);
	}
	p {
		max-width: 36ch;
		margin: 0;
		color: var(--text-quiet);
		line-height: var(--line);
	}
</style>

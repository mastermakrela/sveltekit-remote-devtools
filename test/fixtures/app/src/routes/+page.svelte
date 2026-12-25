<script>
	import { add, count } from './count.remote';
</script>

<button onclick={() => add(1)}>{await count()}</button>

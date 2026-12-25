import { REPOSITORY } from './Frame'

export function About() {
  return (
    <main className="wide page about">
      <h1>How it works</h1>
      <p className="lead">Every number on this site comes from a real network, trained by an engine written from scratch for it.</p>
      <div className="facts-list">
        <section>
          <h2>Its own engine</h2>
          <p>The maths is written in TypeScript without a machine learning library, so each step can be paused, opened up and explained. Training runs in the background, which keeps the page smooth.</p>
        </section>
        <section>
          <h2>Checked against PyTorch</h2>
          <p>Automatic tests compare 108 small networks with PyTorch's own answers: outputs, loss, gradients and updated weights. Exported scripts are also run in PyTorch and trained side by side with this engine.</p>
        </section>
        <section>
          <h2>Rewind without recording</h2>
          <p>The data in each step depends only on the seed and the step number. So going back means replaying from a nearby saved point, which gives exactly the same weights again.</p>
        </section>
        <section>
          <h2>Quests check results</h2>
          <p>A quest never looks for one set answer. It measures what your network does, so any design that works will pass.</p>
        </section>
        <section>
          <h2>Private by design</h2>
          <p>There is no server and no account. Your networks and progress stay in your browser unless you save them to a file.</p>
        </section>
      </div>
      <p><a className="button" href={REPOSITORY}>Read the source code</a></p>
    </main>
  )
}

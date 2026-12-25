import PageTitle from '../../shared/components/PageTitle';

function RouteErrorPage() {
  return (
    <>
      <PageTitle title="Something went wrong" />
      <main className="app-main">
        <section className="app-page" aria-labelledby="error-page-heading">
          <h1 id="error-page-heading">Something went wrong</h1>
          <p>Sorry, this page could not be displayed. Please reload it or return home.</p>
          <p>Unsaved changes may be lost.</p>
          <button className="btn btn-primary" type="button" onClick={() => window.location.reload()}>
            Reload page
          </button>{' '}
          <a className="btn btn-secondary" href="/home">Go to home</a>
        </section>
      </main>
    </>
  );
}

export default RouteErrorPage;

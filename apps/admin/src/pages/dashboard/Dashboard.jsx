import React, { Component } from "react";
import { connect } from "react-redux";
import { getStats } from "../../actions/HTTP-requests/getActions";
import { NavLink, withRouter } from "react-router-dom";
import PageTemplate from "../../components/PageTemplate";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

class Dashboard extends Component {
  componentDidMount() {
    this.props.getStats();
  }

  render() {
    const { stats } = this.props;
    return (
      <PageTemplate title="Dashboard">
        <section>
          <h2>Stats</h2>
          <div className="grid mt-15 mb-100 center-text">
            <article className="card shadow--small col-4--desktop col-12--mobile">
              <div className="dashboard__stat-text">{stats.words || "0"}</div>
              <p className="dashboard__stat-desc">Words added to dictionary</p>
            </article>
            <article className="card shadow--small col-4--desktop col-12--mobile">
              <div className="dashboard__stat-text">{stats.drafts || "0"}</div>
              <p className="dashboard__stat-desc">Assignments not published</p>
            </article>
            <article className="card shadow--small col-4--desktop col-12--mobile">
              <div className="dashboard__stat-text">
                {stats.delayedPublishes || "0"}
              </div>
              <p className="dashboard__stat-desc">
                Assignments delayed publish
              </p>
            </article>
          </div>
        </section>
        <section>
          <h2>Quick Links</h2>
          <div className="grid mt-15 mb-50">
            <NavLink
              className="primary-btn bold--md col-4--desktop col-12--mobile dashboard__quick-link"
              exact
              to="/admin/dictionary/add"
            >
              <FontAwesomeIcon className="mr-15" icon="book" />
              Add Word
            </NavLink>
            <NavLink
              className="primary-btn bold--md col-4--desktop col-12--mobile dashboard__quick-link"
              exact
              to="/admin/vocablist/add"
            >
              <FontAwesomeIcon className="mr-15" icon="clipboard-list" />
              Add Vocab List
            </NavLink>
            <NavLink
              className="primary-btn bold--md col-4--desktop col-12--mobile dashboard__quick-link"
              exact
              to="/admin/assignments/add"
            >
              <FontAwesomeIcon className="mr-15" icon="pencil-alt" />
              Add Assignment
            </NavLink>
          </div>
        </section>
      </PageTemplate>
    );
  }
}

const mapStateToProps = state => ({
  stats: state.get.stats
});

const mapDispatchToProps = dispatch => ({
  getStats: () => dispatch(getStats())
});

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(Dashboard)
);

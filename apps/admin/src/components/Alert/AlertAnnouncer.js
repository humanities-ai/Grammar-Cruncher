import { Component } from "react";
import { connect } from "react-redux";
import { announce, ensureRegions } from "../../utils/announcer";

const PREFIX = { success: "Success: ", warning: "Warning: ", error: "Error: " };

// Renders nothing. Announces state.alert changes through the body-level live regions, which
// outlive route remounts. The last alert seen lives in module scope, so it survives the announcer
// unmounting with its layout: an alert that lands while no layout is mounted (the 404, an unmatched
// sub-path) is announced by the next announcer to mount. The first mount on a page load only
// records. Every UPDATE_ALERT and CLOSE_ALERT makes a new state.alert object; only one with a
// message that differs from the last seen is announced.
let lastSeen;
let started = false;

class AlertAnnouncer extends Component {
  componentDidMount() {
    ensureRegions();
    if (!started) {
      started = true;
      lastSeen = this.props.alert;
      return;
    }
    this.check();
  }

  componentDidUpdate() {
    this.check();
  }

  check() {
    const { alert } = this.props;
    if (alert === lastSeen) return;
    lastSeen = alert;
    if (!alert || !alert.message) return;
    announce(`${PREFIX[alert.type] || ""}${alert.message}`, {
      assertive: alert.type === "error"
    });
  }

  render() {
    return null;
  }
}

const mapStateToProps = state => ({ alert: state.alert });

export default connect(mapStateToProps)(AlertAnnouncer);

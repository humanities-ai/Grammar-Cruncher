import { Component } from "react";
import { connect } from "react-redux";
import { announce, ensureRegions } from "../../utils/announcer";

const PREFIX = { success: "Success: ", warning: "Warning: ", error: "Error: " };

// Renders nothing. Announces state.alert changes through the body-level live regions, which
// outlive route remounts. Mounting records the current alert without announcing it; only a new
// state.alert object (every UPDATE_ALERT and CLOSE_ALERT makes one) with a message is announced.
class AlertAnnouncer extends Component {
  componentDidMount() {
    ensureRegions();
    this.seen = this.props.alert;
  }

  componentDidUpdate() {
    const { alert } = this.props;
    if (alert === this.seen) return;
    this.seen = alert;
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

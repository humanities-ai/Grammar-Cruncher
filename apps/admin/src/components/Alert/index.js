import React, { Component } from "react";
import { connect } from "react-redux";
import { closeAlert } from "../../actions/components/alertActions";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { announce } from "../../utils/announcer";

class Alert extends Component {
  state = {
    success: {
      container: "alert--success",
      message: "alert__message--success"
    },
    warning: {
      container: "alert--warning",
      message: "alert__message--warning"
    },
    error: {
      container: "alert--error",
      message: "alert__message--error"
    }
  };

  // The banner is for sighted users. Screen readers hear the layout's live
  // regions: errors go to the assertive one, everything else to the polite
  // one. Mounting covers a message already in the store when a new page mounts
  // its layout (the redirect after a save), so the region receives it as a
  // change, never born holding it.
  componentDidMount() {
    this.announceMessage();
  }

  componentDidUpdate(prevProps) {
    if (prevProps.message !== this.props.message) {
      this.announceMessage();
    }
  }

  announceMessage() {
    const { type, message } = this.props;
    if (!message) return;
    const prefix = { success: "Success: ", warning: "Warning: ", error: "Error: " };
    announce(`${prefix[type] || ""}${message}`, { assertive: type === "error" });
  }

  render() {
    const { type, message, closeAlert } = this.props;

    return (
      <div id="alertmsg">
        <p />
        {message && (
          <div className={`${this.state[type].container} bold--md`}>
            <div className={`alert__message ${this.state[type].message}`}>
              {type === "success" && "Success: "}
              {type === "warning" && "Warning: "}
              {type === "error" && "Error: "}
              {message}
            </div>
            <button
              aria-label="Close alert"
              className={`
                  alert__close
                  ${this.state[type].message}
                `}
              onClick={closeAlert}
            >
              <FontAwesomeIcon
                className={`
                ${this.state[type].message}
                bold--md
              `}
                icon="times"
              />
            </button>
          </div>
        )}
      </div>
    );
  }
}

const mapStateToProps = state => ({
  message: state.alert.message,
  type: state.alert.type
});

const mapDispatchToProps = dispatch => ({
  closeAlert: () => dispatch(closeAlert())
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Alert);
